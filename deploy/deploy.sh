#!/usr/bin/env bash
# Puts the committed version of the game on https://badwitness.subcult.tv.
# deploy/deploy.sh          build and start the current commit
# deploy/deploy.sh <tag>    go back to a tag that is still on Almaz
# Rounds in progress carry on after the restart.
set -euo pipefail
cd "$(dirname "$0")/.."
site=https://badwitness.subcult.tv
app=/srv/apps/bad-witness
if [[ $# -gt 0 ]]; then
  tag=$1
  ssh almaz "docker image inspect bad-witness:$tag >/dev/null"
else
  [[ -z $(git status --porcelain) ]] || { echo 'Commit your changes first.' >&2; exit 1; }
  tag=$(git rev-parse --short=12 HEAD)
  git archive HEAD | ssh almaz "set -eo pipefail; mkdir -p $app; rm -rf $app/source; mkdir $app/source; tar -x -C $app/source
    docker build -q -f $app/source/deploy/Dockerfile -t bad-witness:$tag $app/source
    cp $app/source/deploy/compose.yml $app/compose.yml"
fi
# The database password is made once, on Almaz, and never leaves it.
ssh almaz "set -e; cd $app; umask 077; touch .env
  grep -q ^POSTGRES_PASSWORD= .env || echo POSTGRES_PASSWORD=\$(openssl rand -hex 24) >> .env
  sed -i /^TAG=/d .env; echo TAG=$tag >> .env
  docker compose up -d --wait --wait-timeout 90"
# The public page must be the one in the image.
want=$(ssh almaz "docker exec bad-witness sha256sum /app/web/dist/index.html" | cut -d' ' -f1)
[[ $(curl -fsS "$site/" | sha256sum | cut -d' ' -f1) == "$want" ]] || { echo "$site is not this version yet." >&2; exit 1; }
curl -fsS "$site/healthz" >/dev/null
echo "$site runs $tag"
