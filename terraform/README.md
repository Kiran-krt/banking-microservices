# Terraform (AWS infrastructure)

Not created yet - **waiting for approval**, because these resources cost money.

Planned modules (to be built one at a time, after approval):

| Module | Purpose |
|--------|---------|
| `vpc` | VPC with public, private (EKS nodes) and database subnets across 2-3 AZs |
| `ecr` | ECR repository `banking/customer-service` (immutable tags, scan on push, KMS encryption) |
| `eks` | EKS cluster `banking-eks`, managed node group, IRSA, VPC CNI network policy, KMS secret encryption |
| `rds` | Amazon RDS PostgreSQL 16 (Multi-AZ, encrypted, password in AWS Secrets Manager) |
| `iam` | Jenkins CI role (ECR push, EKS deploy), IRSA roles for services |
| `addons` | AWS Load Balancer Controller, metrics-server, External Secrets Operator |

Remote state will use an S3 bucket with native S3 state locking and encryption.
