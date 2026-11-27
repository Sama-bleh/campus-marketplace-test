# Floci (local AWS emulator)

Copy `docker-compose.yml` from the `infra/floci/` folder of the **Lab 7 or Lab 8 project**
(download from E-learning) into this folder. Do not write your own: the lab file has the
correct image, ports (4566) and the Floci Dash settings your instructor expects.

Start / stop (Git Bash, project root):

```bash
docker compose -f infra/floci/docker-compose.yml up -d     # start
docker compose -f infra/floci/docker-compose.yml down      # stop (data is lost: just run infra/deploy-all.sh again)
```

Dashboard: http://localhost:4566/_floci/ui
