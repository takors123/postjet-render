# Security

## Report a problem

Please don't open a public issue. Use **Security → Report a vulnerability** on this repository, or write to hello@postjet.io with "postjet-render security" in the subject. Say what you did, what happened, and which version you used.

Fixes go into the latest version only.

## What the package does and doesn't do

- **No network.** It never opens a web address, sends nothing anywhere and has no telemetry. A URL in a spec is refused.
- **Files.** A spec can name any file the process can read. When specs come from someone else, pass `root`: files outside that folder are then refused, symbolic links included.
- **MCP server.** It reads and writes only inside `POSTJET_RENDER_ROOT`, or the folder it is started in. It overwrites files of the same name there. Don't start it in your home folder.
- **ffmpeg** is run with an argument list, never through a shell, on copies in a temporary folder. It may open plain media files only: playlists and concat lists, which can name other files, are refused by content and by ffmpeg's own allow-lists. SVG files are refused for the same reason.
- **Size.** Pictures over 100 megapixels and files over 500 MB are refused. A video is three minutes at most, and ffmpeg has a time limit.

If you render files from strangers on a server, also run it in a container with limits on memory and CPU, and keep ffmpeg and sharp up to date. Their decoders are the largest attack surface here.
