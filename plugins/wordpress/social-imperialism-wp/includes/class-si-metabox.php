<?php
if (!defined('ABSPATH')) {
    exit;
}

class SI_WP_Metabox {
    public static function init() {
        add_action('add_meta_boxes', array(__CLASS__, 'register'));
    }

    public static function register() {
        $settings = SI_WP_Webhook::settings();
        $types = isset($settings['post_types']) && is_array($settings['post_types']) ? $settings['post_types'] : array('post');
        foreach ($types as $type) {
            add_meta_box(
                'si-wp-push',
                'Social Imperialism',
                array(__CLASS__, 'render'),
                $type,
                'side',
                'high'
            );
        }
    }

    public static function render($post) {
        echo '<p>Send this post to Social Imperialism now.</p>';
        echo '<button type="button" class="button button-primary" id="si-wp-push-btn" data-post-id="' . esc_attr($post->ID) . '">Push to Social Imperialism</button>';
        echo '<p id="si-wp-push-msg" class="si-wp-msg"></p>';
    }
}
