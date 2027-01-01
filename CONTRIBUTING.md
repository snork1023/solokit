# Contributing to SoloKit

Thank you for your interest in contributing to SoloKit. This guide explains how to report issues, suggest improvements and submit changes.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Reporting Bugs and Requesting Features

1. Search the existing issues to avoid duplicates.
2. Open a new issue using the appropriate template.
3. Provide enough detail for the problem or request to be understood and reproduced.

## Before You Start

Small fixes may be submitted directly as a pull request. For larger changes, please open an issue first so the approach can be agreed before you invest time in it.

## Getting Started

1. Fork the repository and clone your fork.
2. Create a branch from `main` with a descriptive name, such as `fix/sign-in-error` or `feature/export-button`.
3. Refer to the README for configuration.

## Code Guidelines

- Follow the style and structure of the surrounding code.
- Keep each change focused on a single purpose.
- Avoid unrelated refactoring or formatting changes.
- Do not disable lint rules without a comment explaining why.
- Discuss new dependencies in an issue before adding them.

## Required Checks

Run both commands before opening a pull request, and make sure they complete without errors.

```bash
npm run lint
```
```bash
npm run build
```

Please also test your changes manually. For UI updates, verify light mode, dark mode, mobile responsiveness, and accessibility.

## Commit Messages

Write short, clear messages that describe the change, for example `Fix expired code error on sign in`.

## Submitting a Pull Request

1. Push your branch to your fork.
2. Open a pull request against `main`.
3. Describe what changed and why.
4. Link any related issue.
5. Include screenshots for visual changes.
6. Confirm that the lint and build checks pass.

## Review Process

We will review your pull request and may request changes. Please respond to feedback and push updates to the same branch. Not every contribution can be accepted, but all are appreciated.

## Security

Do not report security vulnerabilities in public issues. Never commit sensitive information.

## Conclusion

Every contribution helps improve SoloKit. Thank you for taking the time to support the project.
