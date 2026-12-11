# Infrastructure

Policy for the infrastructure that runs the application (cloud resources, networking, permissions, etc.).
It is defined as an axis separate from the choice of languages and frameworks ([Language selection](./language-selection.md)).

## Infrastructure as Code

- **Infrastructure is written in Terraform.** Stop building things by hand in the console, and codify the configuration so it can be reviewed and reproduced.
- Every selected resource (compute / DB / storage / network / permissions, etc.) must be expressed in Terraform; leave no manual console operations behind.
- Terraform definitions live in `infra/` of the monorepo (see the monorepo layout in [Architecture overview](./architecture-overview.md)).

## Cloud vendor

- **The cloud vendor depends on the project**, but **use Google Cloud unless otherwise specified**.
- The choice of vendor-specific services is made per project. The result is expressed in Terraform, as above.
