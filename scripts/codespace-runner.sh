#!/usr/bin/env bash
set -euo pipefail

# Pipe a short-lived GitHub runner registration token into this script.
IFS= read -r registration_token
if [[ -z "$registration_token" ]]; then
  echo 'A GitHub runner registration token is required on stdin.' >&2
  exit 1
fi

runner_version=2.339.0
runner_sha256=f0838d46be1acab720e7d01fdb60ff7b3b5b6c763c3de9d045aadfcbbb4a1599
runner_dir="$HOME/actions-runner"
archive="/tmp/actions-runner-linux-x64-${runner_version}.tar.gz"
mkdir -p "$runner_dir"

if [[ ! -x "$runner_dir/config.sh" ]]; then
  curl -fL --retry 4 --retry-delay 3 \
    "https://github.com/actions/runner/releases/download/v${runner_version}/actions-runner-linux-x64-${runner_version}.tar.gz" \
    -o "$archive"
  echo "$runner_sha256  $archive" | sha256sum --check --status
  tar -xzf "$archive" -C "$runner_dir"
  rm -f "$archive"
fi

cd "$runner_dir"
if [[ ! -f .runner ]]; then
  ./config.sh --unattended --url https://github.com/Noor-Ud-Din-Saqib/UniPool \
    --token "$registration_token" --name "$(hostname)-unipool" \
    --labels unipool-cluster --work _work --replace
fi
unset registration_token

if ! pgrep -f "$runner_dir/bin/Runner.Listener" >/dev/null; then
  export PATH="$HOME/.local/bin:$PATH"
  nohup ./run.sh > "$runner_dir/runner.log" 2>&1 < /dev/null &
  sleep 3
fi
pgrep -af "$runner_dir/bin/Runner.Listener" || true
