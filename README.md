# CarbonX | Carbon Credit Trading Platform

CarbonX is a full-stack carbon-credit trading simulator with portfolio tracking, credit retirement, analytics, and a Solidity/Hardhat settlement demo. The project connects a Next.js and TypeScript interface to a FastAPI backend and MongoDB persistence layer; smart-contract interactions provide a local blockchain workflow for demonstration.

**Live app:** [Open CarbonX](https://carbonx-frontend.onrender.com/wallet) · **Source:** [GitHub repository](https://github.com/anshuldikshit9/Carbon_credit_trading_platform)

> CarbonX is an educational simulator. Credits, prices, wallet balances, and settlement flows are demonstration data and are not connected to a regulated carbon registry or a production exchange. The Hardhat path demonstrates contract-backed transactions; it is not a production financial service.

## What it demonstrates

- **Trading workflow:** browse available credits, review a purchase, record a transaction, and view resulting portfolio activity.
- **Wallet and retirement:** inspect a demo wallet, track credit holdings, retire credits, and review retirement receipts and transaction activity.
- **Backend persistence:** FastAPI endpoints coordinate application workflows with MongoDB-backed records.
- **Analytics:** portfolio and market views summarize activity; ANN-based price prediction and Isolation Forest anomaly scoring are included as experimental analytics.
- **Blockchain integration:** Solidity contracts and Hardhat support a local settlement demonstration, with MetaMask activity exposed where configured.
- **Deployment:** the frontend and backend are deployed as separate Render services.

## Architecture

Next.js / TypeScript UI
        | REST/JSON
        v
FastAPI service ----- MongoDB
        |
        +----- Hardhat / Solidity settlement demo

The frontend owns the user-facing marketplace, wallet, and portfolio screens. The API handles application and transaction workflows. MongoDB stores the application-side records, while the local Hardhat environment is used to demonstrate contract interactions.

## Technology

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| API | Python, FastAPI, REST/JSON |
| Persistence | MongoDB |
| Smart contracts | Solidity, Hardhat, MetaMask integration |
| Analytics | ANN-based price prediction, Isolation Forest anomaly detection |
| Deployment | Render (frontend and backend services) |

## Repository map

- src/: Next.js application routes and shared frontend modules.
- backend/: FastAPI application and API-side data workflows.
- smart_contracts/: Solidity and Hardhat demo contracts and scripts.
- contracts/: contract-related project material.
- docker-compose.dev.yml, docker-compose.yml: container-based development configurations.
- FREE_DEPLOY.md, DEVELOPMENT_GUIDE.md, and DOCKER_SETUP.md: deployment and local development notes.

## Run locally

Use the repository's maintained setup guides because the frontend, API, database, and contract demo have separate configuration requirements:

1. Follow [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md) for the current manual setup.
2. Follow [DOCKER_SETUP.md](DOCKER_SETUP.md) for the container-based workflow.
3. Configure local environment values from [.env.example](.env.example). Keep secrets out of source control.
4. For the standalone Hardhat settlement demonstration, see the scripts and notes under smart_contracts/ and FREE_DEPLOY.md.

## Scope

This repository is a portfolio and learning project. Prediction and anomaly outputs are model-driven demonstrations rather than audited market signals. Contract and database records are not proof of real-world carbon-credit ownership or retirement. Review the current deployment and configuration guides before running the services.
