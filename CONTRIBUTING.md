# Contributing to Kicia Graf Local

Thank you for your interest in improving Kicia Graf Local.

## Reporting bugs

When reporting a bug, include:
- Operating system and version.
- Steps to reproduce the issue.
- Expected and actual behavior.
- Relevant error messages or logs.

Do not include passwords, private project files or other sensitive information.

## Code contributions

- Keep changes focused and compatible with the supported platforms.
- Preserve the existing `.kic` project format and backward compatibility unless a format change is explicitly intended.
- Avoid unnecessary runtime dependencies.
- Do not introduce global `pip` installations as an installation requirement.
- Update or add tests when changing application behavior.

## Running tests

Run the test suite from the project root:

```bash
python3 -m unittest discover -s tests -v
```

All tests should pass before submitting a change.

## License

By submitting a contribution, you agree that it may be distributed under the project MIT License.
