#!/usr/bin/env python3
import argparse
import json
import os
import subprocess
import time
from pathlib import Path

PREFIX = 'taskpro-sandbox-dev'
TAGS = [{'Key': 'Project', 'Value': 'TaskPro'}, {'Key': 'Environment', 'Value': 'dev'}, {'Key': 'ManagedBy', 'Value': PREFIX}]
SUBJECT = 'repo:Macintosh393@148985898/task-pro@1407543598:ref:refs/heads/feat/aws-sandbox-dev'
BOOTSTRAP = r'''#!/bin/bash
set -euo pipefail
umask 077
dnf install -y docker python3 util-linux
command -v aws || dnf install -y awscli2
install -d -m 0755 /usr/local/lib/docker/cli-plugins
curl --fail --silent --show-error --location --retry 3 https://github.com/docker/compose/releases/download/v5.6.0/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose
printf '%s  %s\n' 40343e21ca777173e69cff5dbafeb37c6f81f3b0d57d9e597f036e95eb63e76a /usr/local/lib/docker/cli-plugins/docker-compose | sha256sum --check
chmod 0755 /usr/local/lib/docker/cli-plugins/docker-compose
install -d -m 0700 /opt/taskpro /opt/taskpro/releases /opt/taskpro/backups
python3 - <<'ENV'
from pathlib import Path
import secrets
p = Path('/opt/taskpro/.env')
if not p.exists():
    p.write_text('\n'.join(['POSTGRES_USER=taskpro', 'POSTGRES_DB=taskpro', 'POSTGRES_PASSWORD=' + secrets.token_hex(32), 'POSTGRES_ADMIN_PASSWORD=' + secrets.token_hex(32), 'JWT_SECRET=' + secrets.token_hex(64), 'ACCESS_TOKEN_TTL_MINUTES=15', 'REFRESH_TOKEN_TTL_DAYS=1', '']) )
    p.chmod(0o600)
ENV
systemctl enable --now docker amazon-ssm-agent
docker compose version
touch /opt/taskpro/bootstrap-complete
'''


def aws(*args, missing=None):
    result = subprocess.run(['aws', *args, '--region', REGION, '--output', 'json', '--no-cli-pager'], capture_output=True, text=True)
    if result.returncode:
        if missing and any(code in result.stderr for code in missing):
            return None
        raise RuntimeError(result.stderr.strip())
    return json.loads(result.stdout) if result.stdout.strip() else {}


def document(value):
    return json.dumps(value, separators=(',', ':'))


def policy(statements):
    return document({'Version': '2012-10-17', 'Statement': statements})


def statement(actions, resources, **extra):
    return {'Effect': 'Allow', 'Action': actions, 'Resource': resources, **extra}


def role(name, trust):
    existing = aws('iam', 'get-role', '--role-name', name, missing=['NoSuchEntity'])
    if existing:
        if {'Key': 'ManagedBy', 'Value': PREFIX} not in existing['Role'].get('Tags', []):
            raise RuntimeError(f'Refusing to modify unowned IAM role {name}')
        aws('iam', 'update-assume-role-policy', '--role-name', name, '--policy-document', document(trust))
    else:
        aws('iam', 'create-role', '--role-name', name, '--assume-role-policy-document', document(trust), '--tags', document(TAGS))


def main(args):
    identity = aws('sts', 'get-caller-identity')
    if identity['Account'] != args.account_id:
        raise RuntimeError('AWS account does not match --account-id')
    if REGION != 'us-east-1':
        raise RuntimeError('This sandbox bootstrap supports only us-east-1')
    bucket = f'{PREFIX}-{args.account_id}-{REGION}'
    ec2_role = f'{PREFIX}-ec2'
    ci_role = f'{PREFIX}-github'
    provider = f'arn:aws:iam::{args.account_id}:oidc-provider/token.actions.githubusercontent.com'
    plan = {'Account': args.account_id, 'Region': REGION, 'InstanceType': 't3.small', 'DiskGiB': 30, 'PublicPorts': [80], 'Bucket': bucket, 'Roles': [ec2_role, ci_role], 'OIDCSubject': SUBJECT}
    print(json.dumps(plan, indent=2))
    if not args.apply:
        return
    providers = aws('iam', 'list-open-id-connect-providers')['OpenIDConnectProviderList']
    if not any(p['Arn'] == provider for p in providers):
        aws('iam', 'create-open-id-connect-provider', '--url', 'https://token.actions.githubusercontent.com', '--client-id-list', 'sts.amazonaws.com', '--tags', document(TAGS))
    else:
        current = aws('iam', 'get-open-id-connect-provider', '--open-id-connect-provider-arn', provider)
        if 'sts.amazonaws.com' not in current['ClientIDList']:
            raise RuntimeError('Existing OIDC provider lacks required audience; refusing to modify it')
    trust_ec2 = {'Version': '2012-10-17', 'Statement': [{'Effect': 'Allow', 'Principal': {'Service': 'ec2.amazonaws.com'}, 'Action': 'sts:AssumeRole'}]}
    role(ec2_role, trust_ec2)
    aws('iam', 'attach-role-policy', '--role-name', ec2_role, '--policy-arn', 'arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore')
    aws('iam', 'put-role-policy', '--role-name', ec2_role, '--policy-name', 'ReadRelease', '--policy-document', policy([statement(['s3:GetObject'], [f'arn:aws:s3:::{bucket}/releases/*'])]))
    profile = aws('iam', 'get-instance-profile', '--instance-profile-name', ec2_role, missing=['NoSuchEntity'])
    if profile is None:
        aws('iam', 'create-instance-profile', '--instance-profile-name', ec2_role, '--tags', document(TAGS))
        aws('iam', 'add-role-to-instance-profile', '--instance-profile-name', ec2_role, '--role-name', ec2_role)
    elif [r['RoleName'] for r in profile['InstanceProfile']['Roles']] != [ec2_role]:
        raise RuntimeError('Existing instance profile does not match expected role')
    existing_buckets = aws('s3api', 'list-buckets')['Buckets']
    if not any(b['Name'] == bucket for b in existing_buckets):
        aws('s3api', 'create-bucket', '--bucket', bucket, '--object-ownership', 'BucketOwnerEnforced')
        aws('s3api', 'put-bucket-tagging', '--bucket', bucket, '--tagging', document({'TagSet': TAGS}))
    else:
        tagging = aws('s3api', 'get-bucket-tagging', '--bucket', bucket)
        if {'Key': 'ManagedBy', 'Value': PREFIX} not in tagging.get('TagSet', []):
            raise RuntimeError('Refusing to modify unowned S3 bucket')
    aws('s3api', 'put-public-access-block', '--bucket', bucket, '--public-access-block-configuration', 'BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true')
    aws('s3api', 'put-bucket-encryption', '--bucket', bucket, '--server-side-encryption-configuration', document({'Rules': [{'ApplyServerSideEncryptionByDefault': {'SSEAlgorithm': 'AES256'}}]}))
    aws('s3api', 'put-bucket-policy', '--bucket', bucket, '--policy', policy([{'Effect': 'Deny', 'Principal': '*', 'Action': 's3:*', 'Resource': [f'arn:aws:s3:::{bucket}', f'arn:aws:s3:::{bucket}/*'], 'Condition': {'Bool': {'aws:SecureTransport': 'false'}}}]))
    vpcs = aws('ec2', 'describe-vpcs', '--filters', 'Name=is-default,Values=true')['Vpcs']
    if len(vpcs) != 1:
        raise RuntimeError('Expected exactly one default VPC')
    vpc = vpcs[0]['VpcId']
    subnets = aws('ec2', 'describe-subnets', '--filters', f'Name=vpc-id,Values={vpc}')['Subnets']
    subnet = next(s['SubnetId'] for s in sorted(subnets, key=lambda s: s['AvailabilityZone']) if s['MapPublicIpOnLaunch'])
    groups = aws('ec2', 'describe-security-groups', '--filters', f'Name=vpc-id,Values={vpc}', f'Name=group-name,Values={PREFIX}')['SecurityGroups']
    if groups:
        group = groups[0]
        if {'Key': 'ManagedBy', 'Value': PREFIX} not in group.get('Tags', []):
            raise RuntimeError('Refusing to modify unowned security group')
        sg = group['GroupId']
    else:
        sg = aws('ec2', 'create-security-group', '--group-name', PREFIX, '--description', 'TaskPro sandbox dev HTTP', '--vpc-id', vpc, '--tag-specifications', document([{'ResourceType': 'security-group', 'Tags': TAGS}]))['GroupId']
        aws('ec2', 'authorize-security-group-ingress', '--group-id', sg, '--ip-permissions', document([{'IpProtocol': 'tcp', 'FromPort': 80, 'ToPort': 80, 'IpRanges': [{'CidrIp': '0.0.0.0/0'}]}]))
    instances = [i for r in aws('ec2', 'describe-instances', '--filters', f'Name=tag:ManagedBy,Values={PREFIX}', 'Name=instance-state-name,Values=pending,running,stopping,stopped')['Reservations'] for i in r['Instances']]
    if len(instances) > 1:
        raise RuntimeError('Multiple managed dev instances found')
    if instances:
        instance = instances[0]
        if instance['State']['Name'] not in ('pending', 'running'):
            raise RuntimeError('Existing dev instance is stopped; start it explicitly')
        instance_id = instance['InstanceId']
    else:
        ami = aws('ssm', 'get-parameter', '--name', '/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64')['Parameter']['Value']
        time.sleep(10)
        created = aws('ec2', 'run-instances', '--image-id', ami, '--instance-type', 't3.small', '--count', '1', '--client-token', f'{PREFIX}-{args.account_id}', '--iam-instance-profile', f'Name={ec2_role}', '--network-interfaces', document([{'DeviceIndex': 0, 'SubnetId': subnet, 'Groups': [sg], 'AssociatePublicIpAddress': True, 'DeleteOnTermination': True}]), '--metadata-options', 'HttpTokens=required,HttpEndpoint=enabled,HttpPutResponseHopLimit=1', '--credit-specification', 'CpuCredits=standard', '--block-device-mappings', document([{'DeviceName': '/dev/xvda', 'Ebs': {'VolumeSize': 30, 'VolumeType': 'gp3', 'Encrypted': True, 'DeleteOnTermination': True}}]), '--tag-specifications', document([{'ResourceType': kind, 'Tags': TAGS + [{'Key': 'Name', 'Value': PREFIX}]} for kind in ('instance', 'volume')]), '--user-data', BOOTSTRAP)
        instance_id = created['Instances'][0]['InstanceId']
    trust_ci = {'Version': '2012-10-17', 'Statement': [{'Effect': 'Allow', 'Principal': {'Federated': provider}, 'Action': 'sts:AssumeRoleWithWebIdentity', 'Condition': {'StringEquals': {'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com', 'token.actions.githubusercontent.com:sub': SUBJECT}}}]}
    role(ci_role, trust_ci)
    ci_policy = [statement(['s3:PutObject', 's3:GetObject'], [f'arn:aws:s3:::{bucket}/releases/*']), statement(['ssm:SendCommand'], [f'arn:aws:ec2:{REGION}:{args.account_id}:instance/{instance_id}', f'arn:aws:ssm:{REGION}::document/AWS-RunShellScript']), statement(['ssm:GetCommandInvocation', 'ec2:DescribeInstances', 'ssm:DescribeInstanceInformation'], ['*'])]
    aws('iam', 'put-role-policy', '--role-name', ci_role, '--policy-name', 'DeployDev', '--policy-document', policy(ci_policy))
    aws('ec2', 'wait', 'instance-running', '--instance-ids', instance_id)
    instance = aws('ec2', 'describe-instances', '--instance-ids', instance_id)['Reservations'][0]['Instances'][0]
    config = {'AWS_REGION': REGION, 'AWS_ROLE_ARN': f'arn:aws:iam::{args.account_id}:role/{ci_role}', 'AWS_INSTANCE_ID': instance_id, 'AWS_DEPLOY_BUCKET': bucket, 'PUBLIC_URL': f"http://{instance['PublicIpAddress']}"}
    if args.output:
        Path(args.output).write_text(json.dumps(config, indent=2) + '\n')
    print(json.dumps(config, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--account-id', required=True)
    parser.add_argument('--region', default='us-east-1')
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--output')
    arguments = parser.parse_args()
    REGION = arguments.region
    if not os.environ.get('AWS_ACCESS_KEY_ID') or not os.environ.get('AWS_SECRET_ACCESS_KEY'):
        raise SystemExit('Supply the sandbox credentials in the process environment')
    os.environ['AWS_CONFIG_FILE'] = '/dev/null'
    os.environ['AWS_SHARED_CREDENTIALS_FILE'] = '/dev/null'
    os.environ['AWS_EC2_METADATA_DISABLED'] = 'true'
    main(arguments)
