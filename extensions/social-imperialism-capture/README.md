# Social Imperialism Capture

Manifest V3 browser extension for Chrome, Edge, Brave, Opera, and Firefox.

## What it captures

Open a post on Facebook, Instagram, X/Twitter, YouTube, TikTok, LinkedIn, Reddit, Pinterest, Snapchat, Tumblr, Twitch, Flickr, Medium, Quora, Threads, Bluesky, or Vimeo, then use the popup to capture:

- caption / text
- author and handle
- URL
- engagement metadata when the page exposes it
- image and video links

Send the capture into Social Imperialism with a Partner API key (`POST /api/plugins/capture`) and/or the inbound webhook URL from Integrations.

## Install (unpacked)

1. Download `social-imperialism-capture.zip` from Integrations → Plugins & Extensions.
2. Unzip the package.
3. Chrome / Edge / Brave / Opera: open `chrome://extensions`, enable Developer mode, Load unpacked, select the unzipped folder.
4. Firefox: open `about:debugging#/runtime/this-firefox`, Load Temporary Add-on, select `manifest.json`.

## Configure

Open the extension Options page and set:

- API endpoint: `https://socialimperialism.com` or local `http://127.0.0.1:8787`
- Partner API key from Integrations → Partner & Webhooks
- Optional inbound webhook URL and secret

Icons are resized from the official Social Imperialism logo already in this repository.
