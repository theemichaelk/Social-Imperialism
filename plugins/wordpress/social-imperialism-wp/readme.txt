=== Social Imperialism ===
Contributors: socialimperialism
Tags: social media, webhooks, automation, publishing
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Push published WordPress posts into Social Imperialism.

== Description ==

Social Imperialism for WordPress sends newly published posts to your Social Imperialism inbound webhook and `/webhooks/content-published` endpoint.

Features:

* Settings for API Base URL, Partner API Key, inbound webhook URL, and HMAC secret
* Post-type selector
* Auto-push on publish (`transition_post_status`)
* Manual "Push to Social Imperialism" meta box
* Test Connection button
* Recent delivery log

== Installation ==

1. Download `wordpress-plugin.zip` from Social Imperialism → Integrations → Plugins & Extensions.
2. In WordPress, go to Plugins → Add New → Upload Plugin and choose the zip.
3. Activate Social Imperialism.
4. Open Settings → Social Imperialism and paste your API base, Partner API key, inbound webhook URL, and HMAC secret.
5. Click Test Connection, then publish a post.

== Changelog ==

= 1.0.0 =
* First release.
