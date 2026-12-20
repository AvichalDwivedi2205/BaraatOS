"""Emit a self-contained, disposable CloudFormation template on stdout."""

import json
from pathlib import Path


def ref(name):
    return {"Ref": name}


def arn(name):
    return {"Fn::GetAtt": [name, "Arn"]}


def resource(kind, **properties):
    return {"Type": "AWS::" + kind, "Properties": properties}


def template():
    # A dedicated bus and one function per rehearsal. No cross-account publish
    # policy, public HTTP endpoint, API key or permission to call booking tools.
    name = {"Fn::Sub": "${AWS::StackName}-alerts"}
    log_group = {"Fn::Sub": "/aws/lambda/${AWS::StackName}-alerts"}
    policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
                "Resource": arn("Logs"),
            },
            {"Effect": "Allow", "Action": "sqs:SendMessage", "Resource": arn("Inbox")},
        ],
    }
    trust = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"Service": "lambda.amazonaws.com"},
                "Action": "sts:AssumeRole",
            },
        ],
    }
    resources = {
        "Bus": resource("Events::EventBus", Name=name),
        "Inbox": resource(
            "SQS::Queue",
            QueueName={"Fn::Sub": "${AWS::StackName}-alerts.fifo"},
            FifoQueue=True,
            SqsManagedSseEnabled=True,
            MessageRetentionPeriod=900,
            VisibilityTimeout=60,
        ),
        "Logs": resource("Logs::LogGroup", LogGroupName=log_group, RetentionInDays=1),
        "Role": resource(
            "IAM::Role",
            AssumeRolePolicyDocument=trust,
            Policies=[{"PolicyName": "DeliverAndLog", "PolicyDocument": policy}],
        ),
        "Relay": resource(
            "Lambda::Function",
            FunctionName=name,
            Role=arn("Role"),
            Runtime="python3.12",
            Handler="index.handler",
            Timeout=10,
            MemorySize=128,
            Code={"ZipFile": Path(__file__).with_name("handler.py").read_text()},
            Environment={
                "Variables": {
                    "INBOX": ref("Inbox"),
                    "WEDDING": ref("Wedding"),
                    "ACCOUNT": ref("AWS::AccountId"),
                }
            },
        ),
        "Retries": resource(
            "Lambda::EventInvokeConfig",
            FunctionName=ref("Relay"),
            Qualifier="$LATEST",
            MaximumEventAgeInSeconds=300,
            MaximumRetryAttempts=1,
        ),
        "Disruptions": resource(
            "Events::Rule",
            EventBusName=ref("Bus"),
            State="ENABLED",
            EventPattern={
                "source": ["in.baraatos.simulation"],
                "detail-type": ["Disruption.v1"],
                "account": [ref("AWS::AccountId")],
                "detail": {
                    "weddingId": [ref("Wedding")],
                    "version": [1],
                    "kind": ["train.delay", "cab.cancelled", "rain.alert"],
                },
            },
            Targets=[
                {
                    "Id": "replan",
                    "Arn": arn("Relay"),
                    "RetryPolicy": {
                        "MaximumRetryAttempts": 2,
                        "MaximumEventAgeInSeconds": 300,
                    },
                }
            ],
        ),
        "AllowRule": resource(
            "Lambda::Permission",
            FunctionName=ref("Relay"),
            Action="lambda:InvokeFunction",
            Principal="events.amazonaws.com",
            SourceAccount=ref("AWS::AccountId"),
            SourceArn=arn("Disruptions"),
        ),
    }
    return {
        "AWSTemplateFormatVersion": "2010-09-09",
        "Parameters": {
            "Wedding": {
                "Type": "String",
                "AllowedPattern": "wedding-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}",
            }
        },
        "Resources": resources,
        "Outputs": {key: {"Value": ref(key)} for key in ["Bus", "Inbox", "Logs"]},
    }


if __name__ == "__main__":
    print(json.dumps(template()))
