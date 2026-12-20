# Memories policy review

On 20 December 2026 the [album template](memories.yaml) passed all five [project checks](memories.guard). AWS's [Well-Architected Security Pillar mapping](https://github.com/aws-cloudformation/aws-guard-rules-registry/blob/7f7340c26ae5d5e8874651dbffeb12e0e9f505b6/mappings/rule_set_wa-Security-Pillar.json) reported **four violations**. The [full registry](https://github.com/aws-cloudformation/aws-guard-rules-registry/tree/7f7340c26ae5d5e8874651dbffeb12e0e9f505b6/rules/aws) includes those four plus five more. No rules were suppressed. See the [sanitized results](../../evidence/memories/guard.json) for the template digest and rule IDs.

| Rules | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Album privacy and scope | 5 | 0 | 0 |
| AWS Security Pillar | 9 | 4 | 46 |
| Full AWS registry | 29 | 9 | 175 |

Guard initially reported six Security Pillar violations. The S3 deny policy used the string `'false'` for secure transport. [IAM accepts either representation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_grammar.html). Using a Boolean makes that denial visible to Guard. The processor's inline policy became a stack-managed policy with the same statements and role trust. Both checks passed on rerun. The bucket still blocks all four forms of public access and uses SSE-S3.

The revised template passed cfn-lint 1.64.0 for Sydney and the read-only AWS ValidateTemplate API. No stack, change set or billable infrastructure was created. Durable CloudTrail coverage for this validation could not be confirmed. No logging configuration was changed. These checks do not establish deployment readiness.

## Decisions for the rehearsal

The examples below identify the properties checked by Guard. They are alternatives for a deployment review, not a patch to apply together.

- **S3 access logging** would record requests separately from the one-day processor outcomes. It needs a separate private log destination, delivery permissions and a retention decision.
- **CloudWatch Logs** uses [default encryption at rest](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/encrypt-log-data-kms.html). The rule requires a specified KMS key. Using one needs a key policy and an approved cost and retention plan.
- **Lambda networking** uses the Lambda-managed network for S3 access. Attaching the processor to a customer VPC needs approved subnets, security groups, network permissions and a working route to S3.
- **S3 versioning** changes deletion semantics. [A delete by key leaves older versions behind](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html). Keep the photo bucket unversioned until removal can erase every retained version. The ZIP package bucket remains versioned.

```yaml
# Album.Properties
LoggingConfiguration:
  DestinationBucketName: !Ref PrivateAuditBucket  # Requires an authorized log destination
VersioningConfiguration:
  Status: Enabled  # Requires version-aware erasure before use

# Logs.Properties
KmsKeyId: !Ref LogKeyArn  # Requires an existing key that allows CloudWatch Logs

# Processor.Properties
VpcConfig:
  SubnetIds: !Ref PrivateSubnets  # Must have S3 connectivity
  SecurityGroupIds: [!Ref ProcessorSecurityGroup]  # Limit outbound access
```

## Additional full-registry findings

**ACLs.** The registry flags the absence of the legacy AccessControl property. The bucket already uses [BucketOwnerEnforced, which disables ACLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html). Keep the modern ownership setting. The album rules enforce it directly.

**Retention.** Object Lock and replication could retain guest photos or create extra copies. Resolve removal and consent obligations across all copies before considering these options.

**Failure handling.** The current design bounds retries and lets Studio show failed processing. A larger installation should evaluate a short-lived encrypted dead-letter queue and a concurrency limit using measured demand and [available account capacity](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html). Both need separate review before enabling.

```yaml
# Album.Properties
AccessControl: Private  # Legacy spelling checked by one rule, redundant with disabled ACLs
ObjectLockEnabled: true  # Only for an approved retention policy
ReplicationConfiguration:
  Role: !GetAtt ReplicationRole.Arn  # Requires explicit replication permissions
  Rules:
    - Status: Enabled  # Define removal across both buckets first
      Prefix: ready/
      Destination:
        Bucket: !GetAtt ReplicaBucket.Arn  # Approved private destination

# Processor.Properties
ReservedConcurrentExecutions: 2  # Illustrative cap, check the regional quota first
DeadLetterConfig:
  TargetArn: !GetAtt FailureQueue.Arn  # Requires a queue and scoped SendMessage access
```

## Run locally

Use [Guard 3.4.0](https://github.com/aws-cloudformation/cloudformation-guard/releases/tag/3.4.0) on PATH or set CFN_GUARD to the executable path. The [check script](../scripts/check-memories.mjs) reads local files only. It requires no AWS account. Run from site. The first command runs the album checks alone. The second also reads an existing checkout of the registry at commit `7f7340c26ae5d5e8874651dbffeb12e0e9f505b6` and returns exit code 19 for outstanding findings.

```sh
node scripts/check-memories.mjs
node scripts/check-memories.mjs /path/to/aws-guard-rules-registry
```

Twelve temporary copies with deliberate regressions were rejected, including altered transport enforcement, public access settings, retention, event scope, code version, logging and IAM access. These were local tests only.
