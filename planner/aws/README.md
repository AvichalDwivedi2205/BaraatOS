# Optional private Lambda rehearsal

The [live disruption relay](disruptions/README.md) uses its own smaller Lambda. This page covers the separate planner.

This is a server-side package for the synthetic wedding. The default website remains independently runnable. The package never deploys, uploads or invokes anything during installation or tests.

Use an **on-demand Python Lambda Event Function** for a discrete planning request. The service computes one proposal and returns it synchronously. The template has no Function URL, API Gateway, resource grant, event source, provisioned concurrency, inference permission or database access. The execution role can create log streams and write events only inside its own one-day log group. IAM authorizes direct [Lambda Invoke](https://docs.aws.amazon.com/lambda/latest/api/API_Invoke.html) requests over TLS. The Lambda service endpoint is regional. No dedicated private VPC endpoint is provisioned.

## Build and test locally

Run from the parent `planner` directory with uv and Python 3.12 after installing the site's dependencies.

```sh
uv sync --frozen --python 3.12
uv run pytest -q tests/test_lambda.py
uv run python -m aws.package
uv run python -m zipfile -t aws/dist/planner.zip
uvx --python 3.12 --from cfn-lint==1.64.0 cfn-lint -t aws/template.json -r ap-south-1
```

The builder downloads only binary Linux x86_64 wheels, checks their hashes against `uv.lock`, and includes six allowlisted source modules. It omits the HTTP server, test dependencies and Google inference SDK. A build fails above 249,000,000 expanded bytes. The generated ZIP is ignored by Git. Keep the compressed SHA-256 output with any authorized deployment record.

The tested archive had 89,444,261 compressed bytes and 246,766,596 expanded bytes. It passed ZIP integrity checks, and all 90 native Python extensions identified as x86_64 ELF. The template passed cfn-lint 1.64.0. Automated tests run the real handler and Strands graph locally and replace the SDK transport. AWS execution, Linux runtime compatibility, cold start and billing remain unverified until an authorized live rehearsal.

## Limits and spending controls

- The client accepts only weddings marked as synthetic demo data. It retains required IDs and planning facts, removes names, contact and hotel fields, and substitutes anonymous family and vehicle grouping labels. Only use synthetic data and synthetic IDs. The request and response each have a 1 MiB application limit. The handler accepts up to 160 guests, 12 events, eight halls and 160 chairs per hall.
- The graph has a 20-second deadline within the 25-second function timeout. The function rejects work with less than 22 seconds remaining. CP-SAT, OpenMP, NumExpr and OpenBLAS each have one worker or thread. The function uses 2,048 MB, which exceeds [Lambda's one-vCPU equivalent of 1,769 MB](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html). [Reserved concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html) is one. If the account cannot reserve one unit while retaining the required unreserved capacity, keep using the local service.
- The client makes one `RequestResponse` call without retries. It verifies the returned revision, agent scopes, seat assignments, costs and reachability before returning the result. The caller must still enforce organizer identity, approval and transactional persistence. The handler hard-disables all model calls. A workstation's Vertex attempt ledger cannot safely govern multiple Lambda environments.
- These limits reduce exposure per attempt. They cannot enforce the user's $150 aggregate cloud budget. Provisioning, private S3 storage, logging and repeated invocations can incur charges. Keep the stack absent until explicit deployment authorization and a budget check. For a future short rehearsal, remove caller access immediately afterward, delete the stack and remove the specific uploaded S3 object versions.

## Future authorized integration

The ZIP exceeds the [50 MB direct upload limit](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html). A future authorized deployment would need a private, versioned S3 object in the same region, with its digest checked against the local artifact. The CloudFormation template accepts `CodeBucket`, `CodeKey` and `CodeVersion` for that [exact object](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-lambda-function-code.html). It outputs `FunctionArn`. No bucket, caller grant or credential is created by the template.

An authorized same-account server role needs only this identity policy for invocation. Replace the placeholder with the exact output ARN. Use short-lived role credentials supplied by the runtime.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "lambda:InvokeFunction",
    "Resource": "<FunctionArn>"
  }]
}
```

For a future **live** rehearsal only, the following command makes a single authenticated call. It prints summary evidence without the guest list. Keep the ARN and SDK credentials on the trusted server.

```sh
../site/node_modules/.bin/tsx sample.ts | uv run python -m aws.invoke --function-arn "$PLANNER_FUNCTION_ARN"
```

Server integrations may import `aws.invoke.invoke(snapshot, function_arn)` and consume the typed `Result`. The local HTTP worker adapter is a separate integration. It cannot invoke an ARN as a URL. Never place AWS credentials on a guest or organizer device.
