### Fixed

- `--version` and `--help` no longer print ANSI color codes when output is not a terminal,
  such as when piped or captured with `$(bids-validator --version)`.
