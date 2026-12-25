<?php
if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

delete_option('si_wp_settings');
delete_option('si_wp_delivery_log');
