# Build Deploy Capability Model

## Purpose

This document defines the exact build and deploy capabilities the backend supports today.

It must match:

- `apps/api/src/server.ts#getProjectArtifactCapability`
- `apps/api/src/server.ts#createJobMutation`
- `packages/execution/src/index.ts#buildStaticPreview`
- `packages/execution/src/index.ts#buildCloudServicePackage`
- `packages/execution/src/index.ts#createDeployArtifact`
- `packages/orchestrator/src/index.ts#handleBuildJob`

## Project Type Matrix

| Project type | Build support | Deploy support | Truth |
| --- | --- | --- | --- |
| `website` | yes | yes | static preview build and deploy artifact creation |
| `cloud-service` | yes | yes | source-package build and deploy artifact creation as `.tar.gz` |
| `mobile-app` | no | no | files/chat/terminal only in this flow |

## Artifact Truth

### Website

- build output is a preview artifact rooted at `index.html`
- deploy output is a deploy artifact derived from the preview/build directory
- this is not a general framework build system
- missing project context now fails closed instead of generating ambiguous artifact metadata

### Cloud service

- build output is a packaged source artifact
- deploy output is another package artifact, not a hosted runtime target
- no general service runtime, image build, or platform deploy exists here
- missing project context now fails closed instead of producing orphaned package metadata

### Unsupported

- native mobile app bundles
- broad framework auto-detection
- deploy-anything runtime hosting

## Required Labeling

Use these truths consistently:

- website: `Build preview`, `Deploy artifact`
- cloud-service: `Build package`, `Create deploy package`
- mobile-app: `Unsupported in mobile build pipeline`

## Hardening Targets

1. keep unsupported project types failing at API preflight, not later in worker execution
2. make artifact metadata more explicit in runtime payloads and audit logs
3. avoid reusing `deploy` language where the output is only a downloadable package
