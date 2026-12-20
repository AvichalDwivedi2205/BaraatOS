import json
from unittest.mock import Mock

import pytest

from aws.disruptions import consume, handler, publish, template

CONFIG = {"WEDDING": "test-only", "ACCOUNT": "synthetic", "INBOX": "private"}
DETAIL = {
    "weddingId": CONFIG["WEDDING"],
    "version": 1,
    "revision": 2,
    "observedAt": 1000,
    "incidentId": "a0d8bbe0-6792-4236-8b65-56dd79ba3eab",
    "kind": "rain.alert",
}
EVENT = {
    "account": CONFIG["ACCOUNT"],
    "source": "in.baraatos.simulation",
    "detail-type": "Disruption.v1",
    "detail": DETAIL,
}


@pytest.mark.parametrize(
    "patch", [{"kind": "train.delay", "minutes": 45}, {"kind": "cab.cancelled"}, {}]
)
def test_delivery(patch, capsys):
    queue = Mock()
    detail = {**DETAIL, **patch}
    for _ in range(2):
        assert (
            handler.process({**EVENT, "detail": detail}, queue, CONFIG, 1000)
            == "enqueued"
        )
    for call in queue.send_message.call_args_list:
        assert call.kwargs["MessageDeduplicationId"] == detail["incidentId"]
        assert json.loads(call.kwargs["MessageBody"]) == detail
    for line in capsys.readouterr().out.splitlines():
        assert json.loads(line) == {
            "incidentId": detail["incidentId"],
            "kind": detail["kind"],
            "outcome": "enqueued",
        }


@pytest.mark.parametrize(
    "patch",
    [
        {"weddingId": "somebody-else"},
        {"version": True},
        {"minutes": 56},
        {"secret": "private"},
        {"revision": 0},
        {"observedAt": 99},
        {"observedAt": 1031},
        {"kind": []},
        {"kind": "train.delay", "minutes": -1},
        {"incidentId": "a name"},
    ],
)
def test_reject(patch, capsys):
    queue = Mock()
    assert (
        handler.process({**EVENT, "detail": {**DETAIL, **patch}}, queue, CONFIG, 1000)
        == "rejected"
    )
    queue.send_message.assert_not_called()
    assert json.loads(capsys.readouterr().out) == {"outcome": "rejected"}


def test_failure_and_origin(capsys):
    queue = Mock()
    queue.send_message.side_effect = ValueError("PRIVATE")
    for patch in ({"account": "wrong"}, {"source": "bad"}, {"detail-type": "unknown"}):
        assert handler.process({**EVENT, **patch}, queue, CONFIG, 1000) == "rejected"
    with pytest.raises(RuntimeError, match="unavailable"):
        handler.process(EVENT, queue, CONFIG, 1000)
    lines = capsys.readouterr().out
    assert "PRIVATE" not in lines and "delivery_failed" in lines


def test_ack_follows_worker_receipt(monkeypatch):
    queue = Mock()
    queue.receive_message.return_value = {
        "Messages": [{"Body": json.dumps(DETAIL), "ReceiptHandle": "one"}]
    }
    run = Mock(side_effect=TimeoutError)
    monkeypatch.setattr(consume.subprocess, "run", run)
    with pytest.raises(TimeoutError):
        consume.deliver(queue, "test")
    queue.delete_message.assert_not_called()
    run.side_effect = None
    run.return_value.stdout = '{"outcome":"duplicate"}'
    with pytest.raises(RuntimeError, match="Mismatched"):
        consume.deliver(queue, "test")
    queue.delete_message.assert_not_called()
    run.return_value.stdout = json.dumps(
        {
            "outcome": "duplicate",
            "incidentId": DETAIL["incidentId"],
            "kind": DETAIL["kind"],
        }
    )
    consume.deliver(queue, "test")
    queue.delete_message.assert_called_once_with(QueueUrl="test", ReceiptHandle="one")


def test_scoped_template():
    resources = template.template()["Resources"]
    assert resources["Logs"]["Properties"]["RetentionInDays"] == 1
    assert resources["Inbox"]["Properties"]["FifoQueue"] is True
    statements = resources["Role"]["Properties"]["Policies"][0]["PolicyDocument"][
        "Statement"
    ]
    assert all(s["Resource"] != "*" for s in statements)
    assert resources["AllowRule"]["Properties"]["SourceArn"] == template.arn(
        "Disruptions"
    )


def test_publish_minimal_details_and_check_per_entry_failures():
    client = Mock()
    scope = {**DETAIL, "name": "private"}
    event = publish.sample("train.delay", scope, 1234)
    client.put_events.return_value = {"FailedEntryCount": 1, "Entries": [{}]}
    with pytest.raises(RuntimeError, match="accept"):
        publish.send(client, "test", event)
    client.put_events.return_value = {
        "FailedEntryCount": 0,
        "Entries": [{"EventId": "event"}],
    }
    receipt = publish.send(client, "test", event)
    entry = client.put_events.call_args.kwargs["Entries"][0]
    assert "private" not in entry["Detail"]
    assert json.loads(entry["Detail"])["minutes"] == 45
    assert receipt == {"eventId": "event", "incidentId": event["detail"]["incidentId"]}
    with pytest.raises(ValueError):
        publish.sample("train.delay", scope, 1234, 0)


def test_trace_requires_matching_incident_kind_and_delivery():
    from aws.disruptions.trace import correlate

    receipt = {
        "kind": DETAIL["kind"],
        "incidentId": DETAIL["incidentId"],
        "outcome": "pending",
    }
    log = {**receipt, "outcome": "enqueued"}
    logs = Mock()
    logs.filter_log_events.side_effect = [
        {"events": [], "nextToken": "second"},
        {
            "events": [
                {"message": "runtime message"},
                {"message": json.dumps({**log, "kind": "cab.cancelled"})},
                {"message": json.dumps(log), "timestamp": 42},
            ]
        },
    ]
    assert correlate(logs, "test", receipt) == {
        **log,
        "cloudWatchTimeMs": 42,
        "studio": "pending",
    }
    logs.filter_log_events.side_effect = None
    for patch in [
        {"incidentId": "other"},
        {"kind": "train.delay"},
        {"outcome": "delivery_failed"},
    ]:
        logs.filter_log_events.return_value = {
            "events": [{"message": json.dumps({**log, **patch})}]
        }
        with pytest.raises(LookupError):
            correlate(logs, "test", receipt)
    with pytest.raises(ValueError):
        correlate(logs, "test", {**receipt, "incidentId": "invalid"})


def test_sqs_redelivery_after_lost_ack(monkeypatch):
    queue = Mock()
    queue.receive_message.return_value = {
        "Messages": [{"Body": json.dumps(DETAIL), "ReceiptHandle": "delivery"}]
    }
    queue.delete_message.side_effect = [TimeoutError, None]
    run = Mock()
    monkeypatch.setattr(consume.subprocess, "run", run)
    run.return_value.stdout = json.dumps({**DETAIL, "outcome": "pending"})
    with pytest.raises(TimeoutError):
        consume.deliver(queue, "test")
    run.return_value.stdout = json.dumps({**DETAIL, "outcome": "duplicate"})
    consume.deliver(queue, "test")
    assert queue.delete_message.call_count == 2
