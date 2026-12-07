# Security Policy

## Supported versions

Security fixes are provided for the latest published `1.x` release and the `main` branch.

## Reporting a vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Use GitHub's private vulnerability reporting:

1. Open the repository's **Security** tab.
2. Select **Advisories**.
3. Choose **Report a vulnerability**.

If private reporting is unavailable, contact the maintainer through the contact information on their GitHub profile and avoid sharing exploit details publicly.

Please include:

- Affected version or commit
- Operating system and Node version
- Steps to reproduce
- Impact and attack scenario
- Any suggested fix or mitigation
- Whether the issue is already public

## Scope

Examples of in-scope issues:

- Command injection or unsafe shell execution
- Path traversal or unintended file writes
- Leaked tokens or credentials in logs, errors, reports, or JSON
- Malicious package metadata handling
- Supply-chain or release workflow weaknesses
- Dependency vulnerabilities introduced by the project

Out of scope:

- Vulnerabilities in third-party packages that are not exploitable through this CLI
- Issues that require an already compromised local machine
- Social engineering
- Denial of service against the public npm registry

## Response

Maintainers will acknowledge reports on a best-effort basis, usually within 3–5 business days. There is no bug bounty program.

Once a fix is available, the maintainer will coordinate disclosure and credit the reporter when requested.

## Safe harbor

Good-faith security research is welcome. Do not access data that is not yours, disrupt services, or publish exploit details before a fix and disclosure plan are agreed.
