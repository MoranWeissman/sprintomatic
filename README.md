<p align="center"><img src="public/mascot.png" alt="The sprintomatic mascot: a wind-up robot sprinting" width="260"></p>

<h1 align="center">sprintomatic</h1>

<p align="center">
  <b>Run your sprint from a chat.</b><br>
  An AI helper for Azure DevOps that keeps your board up to date,<br>
  tracks your time, and remembers what you did and why.
</p>

<p align="center"><img src="docs/images/demo.gif" alt="A chat on the left, the dashboard on the right: starting a task, marking one as blocked, and closing one with its hours agreed" width="900"></p>

---

## What it does

You work in [Claude Code](https://claude.com/claude-code) or
[GitHub Copilot CLI](https://github.com/features/copilot/cli) like you always
do. sprintomatic sits between the chat and your Azure DevOps board.

- **It keeps the board up to date for you.** Say you're starting a task, and it
  moves to active on the board. Say you're stuck waiting on someone, and it
  moves to blocked, with the reason written down.
- **It tracks your time.** A clock runs while you work on a task. When you're
  done, it asks you to agree the hours before anything goes on the board.
- **It notices what you forget.** A task with nothing done on it for two work
  days, or a timer left on overnight, gets a short note with one suggestion.
  Weekends and days off don't count, and a timer left running with nothing
  happening counts 2 hours at most.
- **It remembers.** Why a task got stuck, what you decided halfway, where you
  stopped yesterday. Tomorrow's chat picks up where today's ended.
- **It shows your day on one screen.** A small dashboard in your browser shows
  what you're working on, what's stuck, and how many hours you have left this
  sprint. Its pages: **Day** (your stories and the daily meeting), **Plan**
  (getting the next sprint ready) and **Retro** (a first draft for the retro
  meeting, from what really happened).
- **Optional: Discovery and Design.** If you work out a problem or write a
  design before the stories, turn these on in Settings. Each one adds its own
  page and its own help in the chat. Both are off until you turn them on.
  Their notes go in one workspace folder, one subfolder per feature. You
  pick that folder in Settings; changing it moves the folder for you.

**What it writes to your board.** So you know before you try it on a real
team board:

- **State changes.** Opening a work session on a task moves it (and its story)
  to your "in work" state straight away, without asking. Blocking and
  unblocking move it to Blocked and back. Closing moves it to Done.
- **Hours.** Original Estimate when a task is made, Remaining Work as you go,
  and Completed Work when you close it, after you agree the number.
- **Comments.** One comment when something gets blocked (with the reason) and
  one when it's unblocked.
- **New items.** Tasks, stories and bugs, only when you ask for them.

- **Removed.** A task that won't happen goes to Removed, with a comment, only
  after you say yes.

It never deletes anything. It works on the items the chat names, so try it on
your own tasks first.

**The board always wins.** sprintomatic never keeps its own copy of your plans
or task states. It reads them from Azure DevOps every time. It only stores what
the board has no place for: your notes and your time.

## How it works

sprintomatic is an [MCP](https://modelcontextprotocol.io) server. MCP is how
an AI chat like Claude Code or Copilot CLI talks to outside tools. sprintomatic
gives the AI tools like `session_start`, `workitem_block` and `session_end`,
plus rules about when to use them. So when you type "starting the login task",
the AI calls `session_start`. That moves the task to active on the board and starts the
clock. You never have to open the board yourself.

The important rules are in the code, not only in the text the AI reads. For
example, the only way to close a task is with its hours. If the AI tries to
close one without them, the tool says no.

## Is it for you?

It probably is if:

- you work alone on your own tasks in **Azure DevOps** (User Stories and Tasks)
- you use **Claude Code** or **GitHub Copilot CLI**
- you want the AI to keep you on track, not just do what you say

It's probably not if you need a team tool, Jira or GitHub Issues, or a
different AI chat. None of those are built.

Know this before you start:

- **It's for one person on one computer.** There's no login and no account. The
  dashboard only works on your own machine.
- **It has opinions.** The AI writes short, plain sentences. Hours are estimated
  once and counted down as you work. Time goes on tasks, never on stories. If
  that's not how you work, this tool will get in your way.
- **It's tested on one setup:** macOS, Node 24, Claude Code and GitHub Copilot
  CLI, and an Azure DevOps project with User Story and Task types and a Blocked state on both. Other
  setups may work, but nobody has tried them yet.

## Try it without a board

Want to look around first? The demo runs on a made-up board (a small team
building a recipe app), so you don't need Azure DevOps or any setup:

```sh
npx sprintomatic demo
```

Then open http://localhost:7778. To try the chat side too, add the demo to
Claude Code under its own name, for one folder only (for Copilot CLI, see
[Use it with GitHub Copilot CLI](#use-it-with-github-copilot-cli)). Run this
in an empty folder you'll use just for trying it:

```sh
claude mcp add -s local sprintomatic-demo -e SPRINTOMATIC_DEMO=1 -- npx -y sprintomatic
```

The demo keeps its data, made-up board included, in `~/.sprintomatic-demo`,
apart from your real data. Delete that folder to start the demo over. Remove it again with `claude mcp remove -s local sprintomatic-demo` from that same folder. Remove the demo before you add the real one, so the chat never sees two sets of the same tools.

## Get started

You need **Node 24** or newer and access to an Azure DevOps project.

**1. Choose how to reach your board.** Either the Azure CLI (the `az`
command, signed in with `az login`), or a personal access token. Both are
explained step by step in [docs/azure-access.md](docs/azure-access.md).

**2. Run the setup.**

```sh
npx sprintomatic setup
```

Setup asks which board you use, what your work week looks like, and whether
you want the Discovery and Design pages. Then it checks that it can reach the
board. You can run it again any time, and you can change everything later in
the dashboard's Settings.

**3. Connect it to your AI chat.** For Claude Code, run this once:

```sh
claude mcp add -s user sprintomatic -- npx -y sprintomatic
```

For GitHub Copilot CLI, setup offers to do it for you. See
[Use it with GitHub Copilot CLI](#use-it-with-github-copilot-cli).

**4. Say hi.** Open a new chat and say good morning. sprintomatic starts the
dashboard at http://localhost:7777 and tells you where your sprint stands.

**Optional:** the session guard reminds the AI to start a session on a task
when you begin work, and starts each chat with a greeting. Turn it on for both
Claude Code and Copilot CLI with `npx sprintomatic guard install` (or
`npm run guard:install` from a clone).

**Optional:** it can read your Outlook calendar, so meetings come out of your
free hours. See [docs/setup/outlook-calendar.md](docs/setup/outlook-calendar.md).

## Use it with GitHub Copilot CLI

If you have Copilot CLI (a `~/.copilot` folder, or `COPILOT_HOME` set), setup
asks whether to connect sprintomatic to it too. Say yes and it does two things:

- **Adds sprintomatic to `~/.copilot/mcp-config.json`**, only if it isn't there
  yet. Other servers in the file are left alone, and the old file is kept as
  `mcp-config.json.bak`. To do it by hand, add this:

  ```json
  {
    "mcpServers": {
      "sprintomatic": {
        "type": "local",
        "command": "npx",
        "args": ["-y", "sprintomatic"],
        "tools": ["*"]
      }
    }
  }
  ```

  For the demo, add a second entry named `sprintomatic-demo` with the same
  lines plus `"env": { "SPRINTOMATIC_DEMO": "1" }`. Copilot only passes `PATH`
  on to MCP servers, so any other setting has to go in `env`.

- **Writes `~/.copilot/instructions/sprintomatic.instructions.md`.** This holds
  the rules for how the AI should use the tools. Claude Code reads these rules
  straight from the MCP server, but Copilot CLI does not show them to the AI
  by default. Copilot does read every file in that folder in every chat, so
  this file does the same job. sprintomatic keeps it up to date each time it
  starts. Don't edit it by hand. To stop using it, delete the file.

The rest works the same way as in Claude Code:

- `npx sprintomatic guard install` (or `npm run guard:install`) also adds the
  session guard and the start-of-chat greeting to `~/.copilot/hooks/`.
- The `skills_sync` tool copies the Discovery and Design skills to
  `~/.copilot/skills/` too.

**Your own skills.** The demo, design, discovery and walkthrough skills ship
with sprintomatic. To use your own versions instead, ask the chat to import
them from a folder (`skills_import`). It keeps a backup of whatever it
replaces. Ask for "the shipped skills" to go back.

## Good to know

- **Your data stays on your computer.** Everything lives in a `.sprintomatic`
  folder in your home folder. There's one database file, plus a plain text file
  per task with its history, so you can read it without the tool.
- **On a Mac, your token goes into the Keychain.** On other systems it's kept as
  plain text in the local settings file.
- **The dashboard starts by itself only when you open a chat.** After a computer
  restart, either open a chat or run `npx sprintomatic dashboard`.
- **Rather stay in the terminal?** Run `npx sprintomatic watch` in a window
  next to your chat. It shows the Daily view in plain text: the task a chat is
  on, chats waiting for your answer, what fits in today, and your stories. It
  updates every 15 seconds. Press `q` to quit.
- **Want to drive it from the terminal?** Run `npx sprintomatic control`. It
  moves like k9s: arrow keys move a cursor bar, Enter goes in, Esc comes back,
  and the path at the bottom shows where you are. `1` is home (the task with
  the timer and what needs you), `2` every Claude chat open in iTerm2, `3`
  your stories. Open a story to see its tasks, then a task to see its time
  against the guess and every note the chats wrote on it, by day; PgDn shows
  older notes. Open a chat to see what it's working on (its title, its board
  task, your last message, its last answer) and its screen live; `m` types it
  a message. Inside a task or a chat, the up and down arrows go to the next
  one. It only types into a chat that shows its normal, empty message box, so
  it can't answer a permission question for you. `/` filters a list, `o` opens it on the board, `t` switches to a green
  look, `?` shows every key. The chat part needs a Mac and iTerm2.
- **Want it in your browser too?** Run `npx sprintomatic extension`, then in
  Chrome or Edge open `chrome://extensions`, turn on Developer mode, press
  "Load unpacked" and pick the folder it prints (on a Mac the path is already
  copied, so press Cmd+Shift+G and paste). Pin it. The button's number counts
  chats waiting for your answer, and a click opens a side panel with your
  timers, chats and stories. On an Azure DevOps work item, a small box in the
  corner shows your time against the guess and the chats' notes by day. It
  only talks to the dashboard on your own computer, and it never changes the
  board.
- **Changed your settings?** Open a new chat to see the change. A chat that's
  already open still uses the old settings.
- **Want chats to talk to you a certain way?** Write your own rules in
  `~/.sprintomatic/house-rules.md`, for example "short sentences" or "never say
  'velocity'". Every new chat reads them after sprintomatic's own rules.

## For developers

To work on the code, run it from a clone instead of from npm:

```sh
git clone <the repo address from its GitHub page>
cd sprintomatic
npm install
npm run setup
```

Setup then prints a `claude mcp add` line that points at your clone. If you
let it connect Copilot CLI, the entry it writes points at your clone too.

- `mcp/server.ts` is what the AI chat talks to: the tools and the instructions
  the AI reads. The list of tools is in [mcp/README.md](mcp/README.md).
- `src/` is the dashboard (React). `server/serve.ts` serves it and its data on
  port 7777.
- `server/` is the shared code. The chat and the dashboard use the same rules.
- `server/ado-client.ts` is the only place that talks to Azure DevOps.
- Every setting is listed in [docs/configuration.md](docs/configuration.md).

Commands:

| Command | What it does |
| --- | --- |
| `npm start` | Builds and starts the dashboard on port 7777 |
| `npm run demo` | The dashboard on a made-up board, on port 7778 |
| `npm run dev` | Live-reloading screens on port 5173 (keep `npm start` running too) |
| `npm run setup` | Runs the guided setup again |
| `npm test` | Runs the tests |
| `npm run build:cli` | Builds the server code into `dist-node/`, the files npm ships |
| `npm run typecheck` | Checks the types. Don't run bare `tsc`: it checks nothing and always passes |

Contributions are welcome.

## License

MIT
