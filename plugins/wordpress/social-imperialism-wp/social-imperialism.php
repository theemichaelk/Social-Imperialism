<?php
/**
 * Plugin Name: Social Imperialism
 * Plugin URI: https://socialimperialism.com
 * Description: Push published WordPress posts into Social Imperialism via Partner API webhooks.
 * Version: 1.0.0
 * Author: Social Imperialism
 * Author URI: https://socialimperialism.com
 * License: GPL-2.0-or-later
 * Text Domain: social-imperialism
 */

if (!defined('ABSPATH')) {
    exit;
}

define('SI_WP_VERSION', '1.0.0');
define('SI_WP_FILE', __FILE__);
define('SI_WP_DIR', plugin_dir_path(__FILE__));
define('SI_WP_URL', plugin_dir_url(__FILE__));

require_once SI_WP_DIR . 'includes/class-si-webhook.php';
require_once SI_WP_DIR . 'includes/class-si-settings.php';
require_once SI_WP_DIR . 'includes/class-si-metabox.php';
require_once SI_WP_DIR . 'includes/class-si-admin.php';

function si_wp_activate() {
    $defaults = array(
        'api_base' => 'https://socialimperialism.com',
        'api_key' => '',
        'webhook_url' => '',
        'hmac_secret' => '',
        'post_types' => array('post'),
        'auto_push' => 1,
    );
    if (!get_option('si_wp_settings')) {
        add_option('si_wp_settings', $defaults);
    }
    if (!get_option('si_wp_delivery_log')) {
        add_option('si_wp_delivery_log', array());
    }
}
register_activation_hook(__FILE__, 'si_wp_activate');

function si_wp_boot() {
    SI_WP_Settings::init();
    SI_WP_Admin::init();
    SI_WP_Metabox::init();
    SI_WP_Webhook::init();
}
add_action('plugins_loaded', 'si_wp_boot');
