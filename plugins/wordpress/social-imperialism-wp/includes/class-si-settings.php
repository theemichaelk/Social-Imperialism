<?php
if (!defined('ABSPATH')) {
    exit;
}

class SI_WP_Settings {
    public static function init() {
        add_action('admin_init', array(__CLASS__, 'register'));
    }

    public static function register() {
        register_setting('si_wp_settings_group', 'si_wp_settings', array(
            'type' => 'array',
            'sanitize_callback' => array(__CLASS__, 'sanitize'),
            'default' => array(),
        ));
    }

    public static function sanitize($input) {
        $input = is_array($input) ? $input : array();
        $types = isset($input['post_types']) && is_array($input['post_types']) ? $input['post_types'] : array('post');
        $clean_types = array();
        foreach ($types as $type) {
            $type = sanitize_key($type);
            if ($type) {
                $clean_types[] = $type;
            }
        }
        return array(
            'api_base' => esc_url_raw(isset($input['api_base']) ? $input['api_base'] : 'https://socialimperialism.com'),
            'api_key' => sanitize_text_field(isset($input['api_key']) ? $input['api_key'] : ''),
            'webhook_url' => esc_url_raw(isset($input['webhook_url']) ? $input['webhook_url'] : ''),
            'hmac_secret' => sanitize_text_field(isset($input['hmac_secret']) ? $input['hmac_secret'] : ''),
            'post_types' => $clean_types ? $clean_types : array('post'),
            'auto_push' => empty($input['auto_push']) ? 0 : 1,
        );
    }
}
