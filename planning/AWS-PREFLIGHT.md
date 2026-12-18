# AWS readiness · BaraatOS

**Checked on 18 December 2026.** Read-only control-plane calls and a local dependency experiment. The product has yet to be implemented. These checks do not establish a successful Bedrock invocation, cloud deployment or wedding replan.

## What the checks established

| Check | Observation | Consequence |
|---|---|---|
| Local development | Node 22, pnpm, uv, Python 3.12, Playwright, Docker CLI, FFmpeg and FFprobe found | Use pinned project dependencies. Presence alone says nothing about browser binaries or the Docker daemon. |
| AWS identity and plan | A connected AWS session passed STS identity lookup. [GetAccountPlanState](https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/API_freetier_GetAccountPlanState.html) returned an active Free plan with credits shown | Confirm this is the intended account. This does not establish service coverage, application credentials or permission to provision. |
| Amazon Bedrock inventory | Mumbai listed Nova models and active system inference profiles | A catalog entry is insufficient evidence of live access. |
| Model authorization | [GetFoundationModelAvailability](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_GetFoundationModelAvailability.html) returned `NOT_AUTHORIZED` for Nova Lite, Nova 2 Lite, Nova Micro and Nova Pro in Mumbai. The two Lite checks in N. Virginia returned the same status. | No inference attempted. Cause unresolved. Do not infer an account-wide ban or purchase an upgrade. An authorized model/profile or supported sandbox is needed for a live claim. |
| Infrastructure tools | AWS CLI v2 installation detected. The Session Manager plugin was absent from the command path. SAM and CDK CLIs were absent. | The proposed CloudFormation path does not require SAM or CDK. Arrange Session Manager support before the private host rehearsal. [Prerequisites](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-prerequisites.html) |
| Local AWS open source | Strands Agents 1.70.0 and OR-Tools 9.15.6755 passed the reduced experiment below | Real SDK execution is feasible without model calls. This is a dependency check only. |

No access keys, account numbers, personal data or balance amounts are needed in this document. No resource was created, link published, subscription started or model invoked.

## The architecture to implement

1. **Use the same AWS Strands graph everywhere.** Python custom nodes can run actual inventory and routing functions in deterministic mode. Bedrock-backed agents use scoped tools in live mode. Keep graph inputs to opaque run references and revision IDs. Each worker fetches a projection appropriate to its purpose. Require both results for the same wedding, event, run, revision and schema before seating. Check the final expected result explicitly. The graph may report completion even if a conditional branch was skipped. [Graph](https://strandsagents.com/latest/documentation/docs/user-guide/concepts/multi-agent/graph/) · [Hooks](https://strandsagents.com/latest/documentation/docs/user-guide/concepts/agents/hooks/)
2. **Host privately on AWS when covered.** Use [CloudFormation](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/Welcome.html) for one short-lived eligible EC2 instance, a restricted role, encrypted [EBS](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-volumes.html) and no public inbound ports. Estimate one host with 2 vCPU and 4 GiB RAM for rehearsal, prebuilt assets and approximately 12 GiB of disk. Resize only after measurement and coverage checks. Prefer an existing covered network with outbound access. Verify any IPv4, data, storage, endpoint and logging charges individually. Avoid provisioning NAT gateways, load balancers or new paid services. Keep media capture on the workstation. Use [Systems Manager port forwarding](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-start.html) to a trusted loopback HTTPS origin, and two browser contexts through the same tunnel. No inbound SSH or public app link.
3. **Use Bedrock only on a permitted route.** For a Mumbai source, test a permitted tool-capable model/profile after the account owner confirms scope and covered use. The [Nova Lite model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-lite.html) documents APAC inference and [Nova 2 Lite](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-2-lite.html) documents global routing from Mumbai. Do not silently enable cross-region inference. Recheck availability at execution. Use temporary credentials and a role restricted to the requested target and required project or underlying destination resources. Confirm access for [Converse](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html) and [ConverseStream](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ConverseStream.html) as used by the configured provider. Avoid third-party activation or subscriptions. [AWS model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html)
4. **Bound the live test.** First use a single synthetic request with a strict token cap to exercise one read-only tool and schema validation. Then run the two-budget scenario with the same agents, solver and verifier. Initial ceilings are 512 output tokens per model call, three calls per agent, a 20-second overall planning deadline per request and no automatic retry for permissions or invalid input. Stop on a coverage or authorization problem. Pass anonymous, aggregate data only. Keep the full assignment matrix outside the model. Catch partial responses, unexpected tools and malformed structures. Never report live success from a catalog lookup.
5. **Show evidence a judge can follow.** For the matching run in History, record the real SDK version, execution location, provider, revision, redacted run reference, tool or node names, elapsed time, returned eligibility, actual solver status, verifier result and linked sandbox receipt. For live use, collect a provider request reference and usage if returned. Keep raw prompts, guest names, personal records, credentials, account IDs and private reasoning out of the trace. Compare the declined ₹30,000 run with the selected ₹50,000 run. A run identifier is useful only when the output also demonstrates a changed result.
6. **Close down safely.** Save only redacted evidence and the release manifest. Check restart persistence before cleanup. Tear down only the tagged demo stack and its temporary resources within its authorized lifetime. Confirm no paid storage or network components remain. Retain the local seed and reproduction instructions.

### What the film may say

| What actually ran | Honest on-screen label |
|---|---|
| EC2, Strands and successful Bedrock tool use | “AWS EC2 · Strands Agents · Amazon Bedrock” followed by the actual model/profile |
| Local application with a successful Bedrock run | “Local app · Strands Agents · Amazon Bedrock” |
| EC2 with deterministic nodes | “AWS EC2 · Strands Agents · Demo planner” |
| Local deterministic graph | “AWS Strands Agents · Local · Demo planner” |

Always mark the cold wave as a sample and the hall confirmation as sandbox. The [event page](https://www.wemakedevs.org/aws/winter) accepts genuine local Strands use. That option satisfies the event's AWS pathway while leaving the requested hosted deployment and live inference explicitly unverified. If the graph itself fails, the film has no AWS proof and should not claim it.

## Reproducible dependency experiment

**Question.** Can two local Strands branches overlap and gate a real CP-SAT call on matching revisions? Does the same stale input pass an unguarded graph?

**Result.** The two nodes started before either finished. With matching revisions, the gated node executed once and solved 120 distinct integer assignments out of 128, with four limited to the first eight values. With a stale input, it did not run. Without the condition, the stale case reached the solver. All three graph runs reported `COMPLETED`. This justifies the explicit barrier and checking the expected output. Inspecting the installed Python graph implementation also showed a satisfied incoming edge could enable a node.

This test uses artificial branch delays and a reduced domain. It does not compute real wedding seats, paths, preferences, money, privacy or latency. The first native OR-Tools import was slow on this machine. Warm the process before timed rehearsals and measure cold startup separately.

Run the following from a shell with uv. Omit `--offline` on initial installation if the dependencies are not already cached. No AWS account is required for the probe.

```bash
AWS_EC2_METADATA_DISABLED=true uv run --no-project --isolated --offline --python 3.12 --with strands-agents==1.70.0 --with ortools==9.15.6755 python - <<'PY'
import asyncio
from importlib.metadata import version
from strands.multiagent import GraphBuilder
from strands.multiagent.base import MultiAgentBase, MultiAgentResult, Status
from ortools.sat.python import cp_model

async def probe(stale=False, gated=True):
    seen, trace = {}, []
    class Node(MultiAgentBase):
        def __init__(self, name):
            self.name = name
        async def invoke_async(self, task, invocation_state=None, **kwargs):
            trace.append("start " + self.name)
            if self.name != "join":
                await asyncio.sleep(.02 if self.name == "A" else .01)
                seen[self.name] = 6 if self.name == "B" and stale else 7
            else:
                m = cp_model.CpModel()
                x = [m.new_int_var(0, 127, f"x{i}") for i in range(120)]
                m.add_all_different(x)
                for v in x[:4]: m.add(v < 8)
                s = cp_model.CpSolver()
                s.parameters.num_search_workers = 1
                s.parameters.max_time_in_seconds = 5
                result = s.solve(m)
                assert result in (cp_model.OPTIMAL, cp_model.FEASIBLE)
                values = [s.value(v) for v in x]
                assert len(set(values)) == 120 and all(v < 8 for v in values[:4])
                trace.append("distinct=" + str(len(set(values))))
            trace.append("end " + self.name)
            return MultiAgentResult(status=Status.COMPLETED)
    b = GraphBuilder()
    b.set_execution_timeout(10)
    b.set_max_node_executions(4)
    for n in ["A","B","join"]:
        b.add_node(Node(n), n)
    for n in ["A","B"]:
        b.set_entry_point(n)
        b.add_edge(n, "join", condition=(lambda state: seen == {"A":7,"B":7}) if gated else None)
    outcome=await b.build().invoke_async("probe")
    print(stale, gated, outcome.status, trace)
    assert trace.count("start join") == int(not stale or not gated)
    assert max(trace.index("start A"), trace.index("start B")) < min(trace.index("end A"),trace.index("end B"))
    assert outcome.status == Status.COMPLETED

print("strands-agents",version("strands-agents"),"ortools",version("ortools"))
asyncio.run(probe())
asyncio.run(probe(stale=True))
asyncio.run(probe(stale=True,gated=False))
PY
```

Observed successful output after correcting the local test harness signature and setting execution limits.

```text
strands-agents 1.70.0 ortools 9.15.6755
False True Status.COMPLETED ['start A', 'start B', 'end B', 'end A', 'start join', 'distinct=120', 'end join']
True True Status.COMPLETED ['start A', 'start B', 'end B', 'end A']
True False Status.COMPLETED ['start A', 'start B', 'end B', 'end A', 'start join', 'distinct=120', 'end join']
```

The first two flags are stale input and gate enabled. Scheduling order may vary. Overlap, assignment uniqueness and whether the solver ran are the assertions.
