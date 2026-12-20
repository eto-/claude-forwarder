# claude-forwarder

Send terminal output and files from any shell straight into a claude.ai chat
as attachments, without going through the clipboard.

    make 2>&1 | cf          # stdin -> attachment in the active chat
    cf ./run_test args      # run a command, attach its output
    cf -c ptolemy data.csv  # attach a file to the chat whose title matches /ptolemy/

Work in progress. Components (planned):

1. `cf`: client, talks to the hub over `ssh -C`
2. `cf-relay`: runs on the hub host, identifies the user via SO_PEERCRED
3. hub: Ruby (stdlib only), WebSocket server for the browser tabs
4. userscript (Tampermonkey): receives files and attaches them to the chat

`test/cf-test.user.js` is a feasibility test for the browser side.
