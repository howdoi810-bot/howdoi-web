---
schema_version: 1
title: "Install Vox Director on macOS and make a collage video"
slug: "install-vox-director"
description: "Set up the Vox Director skill in Claude Code and turn a text topic into a short narrated collage video."
language: "en"
tool_name: "Vox Director"
repository: "https://github.com/Alisa0808/vox-director"
category: "media-tools"
tags: ["macos", "video", "claude-code"]
target_platform: "macOS 15 or later (Apple Silicon)"
target_shell: "Zsh"
source_version: "6a85a7c341610442a6a5b1885e6e0217ab82a11f"
source_reviewed_at: "2026-11-24"
verification: "docs-only"
publication_status: "published"
build_with_me: false
---

# Install Vox Director on macOS

Vox Director is a Claude Code skill that turns a topic into a narrated collage video. For a first run, use a text-only topic so you can generate a sample without supplying photos or recordings. [Project README](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/README.md)

> Documentation reviewed November 24, 2026. The installation and render were not run for this guide.

## Before you start

Use an Apple Silicon Mac running macOS 15 or later, Terminal with Zsh, Git, Python 3 with `venv`, Homebrew, and a signed-in Claude Code CLI. Keep internet access available during setup and rendering. [Homebrew setup](https://docs.brew.sh/Installation) · [Python virtual environments](https://docs.python.org/3/library/venv.html) · [Claude Code setup](https://code.claude.com/docs/en/setup)

Create an Atlas Cloud account and a model API key. You need enough account balance for the render. The style previews already submit billable image requests, and the total depends on the models, clip lengths, resolution, and how many alternatives you generate. Check the current rates before approving generation. Claude Code access is separate. [Atlas Cloud API keys](https://www.atlascloud.ai/docs/api-keys) · [Atlas Cloud billing](https://www.atlascloud.ai/docs/billing)

## Install and run

### 1. Install FFmpeg and set up the project

In Terminal, install FFmpeg and verify that both executables are available. [Homebrew FFmpeg formula](https://formulae.brew.sh/formula/ffmpeg)

```zsh
brew install ffmpeg
command -v ffmpeg ffprobe
```

From the same Terminal, make a new workspace and install the skill there. The checkout is pinned to the reviewed commit because the project has no tagged release. Claude Code finds project skills under `.claude/skills/`. [Reviewed commit](https://github.com/Alisa0808/vox-director/commit/6a85a7c341610442a6a5b1885e6e0217ab82a11f) · [Claude Code skill locations](https://code.claude.com/docs/en/skills#choose-where-skills-load)

```zsh
mkdir "$HOME/vox-director-demo" &&
  cd "$HOME/vox-director-demo" &&
  git init &&
  mkdir -p .claude/skills &&
  git clone https://github.com/Alisa0808/vox-director.git .claude/skills/vox-director &&
  git -C .claude/skills/vox-director checkout --detach 6a85a7c341610442a6a5b1885e6e0217ab82a11f
```

In that workspace, create a virtual environment for Pillow, which the skill uses to draw captions. [Pillow installation](https://pillow.readthedocs.io/en/stable/installation/basic-installation.html)

```zsh
python3 -m venv .venv &&
  source .venv/bin/activate &&
  python3 -m pip install Pillow
```

### 2. Start Claude Code and request a sample

From the workspace, enter your key at the hidden Terminal prompt, then launch Claude Code in the same shell. Keep the key out of the chat and project files. [Zsh read command](https://zsh.sourceforge.io/Doc/Release/Shell-Builtin-Commands.html) · [Skill prerequisites](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/SKILL.md#prerequisites-check-dont-skip)

```zsh
read -rs 'ATLASCLOUD_API_KEY?Atlas Cloud API key: '
printf '\n'
export ATLASCLOUD_API_KEY
claude
```

Enter this prompt in Claude Code. Review the beat map before allowing any paid calls. After the style previews finish, pick the look before the agent renders the remaining assets. [Skill workflow](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/SKILL.md#standard-workflow-topic--film)

```text
/vox-director Make a short English 16:9 collage explainer about the water cycle from text only. Use out/water-cycle inside this workspace. Show me the beat map and ask before starting each stage that makes paid Atlas Cloud calls. Let me pick the style from the previews.
```

## Confirm it works

After the render, return to Terminal in `~/vox-director-demo` and check the assembled file. Expect both a video and an audio stream plus a positive duration. Play the file to check the narration and captions. [Assembly script](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/scripts/assemble.py) · [ffprobe documentation](https://ffmpeg.org/ffprobe.html)

```zsh
ffprobe -v error -show_entries stream=codec_type:format=duration -of default=noprint_wrappers=1 out/water-cycle/final.mp4
```

## Limitations

- Atlas Cloud forwards prompts and generation inputs to the selected model providers. Use a generic topic and keep confidential material out of the run. [Atlas Cloud privacy](https://www.atlascloud.ai/docs/privacy)
- This commit pins the skill files. The cloud model catalog and prices can change, and the skill's instructions call for checking model IDs before a run. [Atlas Cloud model catalog](https://api.atlascloud.ai/api/v1/models) · [Project model guidance](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/SKILL.md#model-selection-always-verify-ids-live)
- The repository uses the MIT license for its code. Check the terms for any media you add before publishing the result. [Repository license](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/LICENSE)

## Sources

- [Vox Director README at the reviewed commit](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/README.md)
- [Vox Director workflow at the reviewed commit](https://github.com/Alisa0808/vox-director/blob/6a85a7c341610442a6a5b1885e6e0217ab82a11f/SKILL.md)
- [Claude Code skills documentation](https://code.claude.com/docs/en/skills)
- [Atlas Cloud billing overview](https://www.atlascloud.ai/docs/billing)
