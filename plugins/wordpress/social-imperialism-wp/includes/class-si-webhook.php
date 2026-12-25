<?php
if (!defined('ABSPATH')) {
    exit;
}

class SI_WP_Webhook {
    public static function init() {
        add_action('transition_post_status', array(__CLASS__, 'on_transition'), 10, 3);
    }

    public static function settings() {
        $defaults = array(
            'api_base' => 'https://socialimperialism.com',
            'api_key' => '',
            'webhook_url' => '',
            'hmac_secret' => '',
            'post_types' => array('post'),
            'auto_push' => 1,
        );
        $saved = get_option('si_wp_settings', array());
        return wp_parse_args(is_array($saved) ? $saved : array(), $defaults);
    }

    public static function on_transition($new_status, $old_status, $post) {
        if ($new_status !== 'publish' || $old_status === 'publish') {
            return;
        }
        $settings = self::settings();
        if (empty($settings['auto_push'])) {
            return;
        }
        $types = isset($settings['post_types']) && is_array($settings['post_types']) ? $settings['post_types'] : array('post');
        if (!in_array($post->post_type, $types, true)) {
            return;
        }
        self::push_post($post->ID, 'auto');
    }

    public static function payload_for_post($post_id) {
        $post = get_post($post_id);
        if (!$post) {
            return null;
        }
        $thumb = get_the_post_thumbnail_url($post_id, 'full');
        return array(
            'event' => 'content.published',
            'source' => 'wordpress',
            'data' => array(
                'id' => $post->ID,
                'title' => get_the_title($post),
                'url' => get_permalink($post),
                'excerpt' => wp_strip_all_tags(get_the_excerpt($post)),
                'content' => wp_strip_all_tags($post->post_content),
                'status' => $post->post_status,
                'type' => $post->post_type,
                'author' => get_the_author_meta('display_name', $post->post_author),
                'image' => $thumb ? $thumb : '',
                'publishedAt' => get_post_time('c', true, $post),
            ),
        );
    }

    public static function sign($body, $secret) {
        if (!$secret) {
            return '';
        }
        return hash_hmac('sha256', $body, $secret);
    }

    public static function post_json($url, $payload, $settings) {
        $body = wp_json_encode($payload);
        $headers = array(
            'Content-Type' => 'application/json',
            'User-Agent' => 'SocialImperialism-WordPress/' . SI_WP_VERSION,
        );
        if (!empty($settings['hmac_secret'])) {
            $headers['X-SI-Webhook-Secret'] = $settings['hmac_secret'];
            $headers['X-SI-Signature'] = 'sha256=' . self::sign($body, $settings['hmac_secret']);
        }
        if (!empty($settings['api_key'])) {
            $headers['X-SI-API-Key'] = $settings['api_key'];
        }
        $response = wp_remote_post($url, array(
            'timeout' => 15,
            'headers' => $headers,
            'body' => $body,
        ));
        if (is_wp_error($response)) {
            return array('ok' => false, 'status' => 0, 'error' => $response->get_error_message());
        }
        $code = (int) wp_remote_retrieve_response_code($response);
        return array(
            'ok' => $code >= 200 && $code < 300,
            'status' => $code,
            'body' => wp_remote_retrieve_body($response),
        );
    }

    public static function log_delivery($entry) {
        $log = get_option('si_wp_delivery_log', array());
        if (!is_array($log)) {
            $log = array();
        }
        array_unshift($log, $entry);
        update_option('si_wp_delivery_log', array_slice($log, 0, 30), false);
    }

    public static function push_post($post_id, $mode = 'manual') {
        $settings = self::settings();
        $payload = self::payload_for_post($post_id);
        if (!$payload) {
            return array('ok' => false, 'error' => 'Post not found');
        }

        $results = array();
        $api_base = untrailingslashit($settings['api_base'] ? $settings['api_base'] : 'https://socialimperialism.com');

        if (!empty($settings['webhook_url'])) {
            $results['inbound'] = self::post_json($settings['webhook_url'], $payload, $settings);
        }
        $results['contentPublished'] = self::post_json($api_base . '/webhooks/content-published', $payload, $settings);
        $results['contentPublishedApi'] = self::post_json($api_base . '/api/webhooks/content-published', $payload, $settings);

        $ok = false;
        foreach ($results as $row) {
            if (!empty($row['ok'])) {
                $ok = true;
            }
        }

        self::log_delivery(array(
            'at' => gmdate('c'),
            'postId' => $post_id,
            'title' => $payload['data']['title'],
            'mode' => $mode,
            'ok' => $ok,
            'results' => $results,
        ));

        return array('ok' => $ok, 'results' => $results);
    }

    public static function test_connection() {
        $settings = self::settings();
        $api_base = untrailingslashit($settings['api_base'] ? $settings['api_base'] : 'https://socialimperialism.com');
        if (empty($settings['api_key'])) {
            return array('ok' => false, 'error' => 'Partner API key is required');
        }
        $response = wp_remote_get($api_base . '/api/v1/status', array(
            'timeout' => 12,
            'headers' => array(
                'X-SI-API-Key' => $settings['api_key'],
                'User-Agent' => 'SocialImperialism-WordPress/' . SI_WP_VERSION,
            ),
        ));
        if (is_wp_error($response)) {
            return array('ok' => false, 'error' => $response->get_error_message());
        }
        $code = (int) wp_remote_retrieve_response_code($response);
        $body = json_decode(wp_remote_retrieve_body($response), true);
        return array(
            'ok' => $code >= 200 && $code < 300,
            'status' => $code,
            'body' => $body,
        );
    }
}
