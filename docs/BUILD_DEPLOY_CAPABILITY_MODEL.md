# Build And Deploy Capability Model

## Supported Project Types

### `website`

- supports preview artifact build
- supports deploy artifact creation
- current output is artifact-oriented, not a broad framework-hosting promise

### `cloud-service`

- supports package build artifacts
- supports deploy package artifacts
- current output is packaging, not general remote runtime deployment

### `mobile-app`

- build unsupported
- deploy unsupported
- must stay fail-closed until real backend support exists

## Required Truth

The backend must distinguish:

- static preview build
- build artifact
- deploy artifact
- unsupported project type

The API should always return enough detail for the client to explain why a path is unsupported without implying that the backend almost supports it.

## Hardening Direction

- tighten project-type routing and unsupported-path responses
- improve manifest and artifact metadata so outputs are attributable to project and runtime context
- keep “build anything” language out of the app and docs
- treat project-root materialization as execution context, not as proof of durable working-directory state
