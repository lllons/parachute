# Publishing the extension

Publishing needs your own developer account, so it is done by hand. Once listed, users click **Add** instead of
Developer mode and Load unpacked.

## Build the package

```powershell
Compress-Archive -Path ext/* -DestinationPath store/parachute-extension.zip -Force
```

## Where

- Edge Add-ons: https://partner.microsoft.com/dashboard/microsoftedge (free)
- Chrome Web Store: https://chrome.google.com/webstore/devconsole (one-time fee)

You also need at least one screenshot (1280x800) and the privacy policy below at a public URL.

## Listing text

**Name:** Parachute

**Summary:** Lets an AI agent on your own computer control tabs in this browser.

**Description:** Parachute connects an AI coding agent running on your computer to this browser, so it can open
pages, click, type and play games when you ask it to. It works only with the free Parachute program running on
the same computer (Windows or macOS). Click the toolbar icon or press Alt+Shift+X to stop the agent at once.

**Single purpose:** Let a program on the same computer control browser tabs at the user's request.

## Permission reasons

- `debugger`: send mouse and keyboard input, read the page and take screenshots in the tab the agent works on.
- `tabs`: list, open, switch and close tabs when the agent is asked to.
- `alarms`: reconnect to the local program after it restarts.

## Privacy policy

The Parachute extension sends tab titles, addresses, page content and screenshots only to the Parachute program
on your own computer (127.0.0.1). The extension has no servers, analytics or accounts and stores nothing.
The AI agent you connect to Parachute receives what it asks to see and may send it to its model provider under
that provider's privacy policy. Reviewers: the extension does nothing without the local program.
