<?php
if (!defined('ABSPATH')) {
    exit;
}

class SI_WP_Admin {
    public static function init() {
        add_action('admin_menu', array(__CLASS__, 'menu'));
        add_action('admin_enqueue_scripts', array(__CLASS__, 'assets'));
        add_action('wp_ajax_si_wp_test_connection', array(__CLASS__, 'ajax_test'));
        add_action('wp_ajax_si_wp_push_post', array(__CLASS__, 'ajax_push'));
    }

    public static function menu() {
        add_options_page(
            'Social Imperialism',
            'Social Imperialism',
            'manage_options',
            'social-imperialism',
            array(__CLASS__, 'render')
        );
    }

    public static function assets($hook) {
        if ($hook !== 'settings_page_social-imperialism' && $hook !== 'post.php' && $hook !== 'post-new.php') {
            return;
        }
        wp_enqueue_style('si-wp-admin', SI_WP_URL . 'assets/admin.css', array(), SI_WP_VERSION);
        wp_enqueue_script('si-wp-admin', SI_WP_URL . 'assets/admin.js', array('jquery'), SI_WP_VERSION, true);
        wp_localize_script('si-wp-admin', 'SI_WP', array(
            'ajaxUrl' => admin_url('admin-ajax.php'),
            'nonce' => wp_create_nonce('si_wp_admin'),
        ));
    }

    public static function render() {
        if (!current_user_can('manage_options')) {
            return;
        }
        $settings = SI_WP_Webhook::settings();
        $log = get_option('si_wp_delivery_log', array());
        $post_types = get_post_types(array('public' => true), 'objects');
        include SI_WP_DIR . 'includes/views/settings-page.php';
    }

    public static function ajax_test() {
        check_ajax_referer('si_wp_admin', 'nonce');
        if (!current_user_can('manage_options')) {
            wp_send_json_error(array('error' => 'Forbidden'), 403);
        }
        $result = SI_WP_Webhook::test_connection();
        if (!empty($result['ok'])) {
            wp_send_json_success($result);
        }
        wp_send_json_error($result);
    }

    public static function ajax_push() {
        check_ajax_referer('si_wp_admin', 'nonce');
        if (!current_user_can('edit_posts')) {
            wp_send_json_error(array('error' => 'Forbidden'), 403);
        }
        $post_id = isset($_POST['postId']) ? (int) $_POST['postId'] : 0;
        $result = SI_WP_Webhook::push_post($post_id, 'manual');
        if (!empty($result['ok'])) {
            wp_send_json_success($result);
        }
        wp_send_json_error($result);
    }
}
