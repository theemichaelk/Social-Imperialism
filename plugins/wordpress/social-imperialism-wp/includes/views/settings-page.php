<?php
if (!defined('ABSPATH')) {
    exit;
}
?>
<div class="wrap si-wp-wrap">
  <h1>
    <img src="<?php echo esc_url(SI_WP_URL . 'assets/icon48.png'); ?>" alt="" width="32" height="32" />
    Social Imperialism
  </h1>
  <form method="post" action="options.php">
    <?php settings_fields('si_wp_settings_group'); ?>
    <table class="form-table" role="presentation">
      <tr>
        <th scope="row"><label for="si_api_base">API Base URL</label></th>
        <td>
          <input name="si_wp_settings[api_base]" id="si_api_base" type="url" class="regular-text" value="<?php echo esc_attr($settings['api_base']); ?>" />
          <p class="description">Cloud: https://socialimperialism.com · Local: http://127.0.0.1:8787</p>
        </td>
      </tr>
      <tr>
        <th scope="row"><label for="si_api_key">Partner API Key</label></th>
        <td><input name="si_wp_settings[api_key]" id="si_api_key" type="password" class="regular-text" value="<?php echo esc_attr($settings['api_key']); ?>" autocomplete="off" /></td>
      </tr>
      <tr>
        <th scope="row"><label for="si_webhook_url">Inbound Webhook URL</label></th>
        <td><input name="si_wp_settings[webhook_url]" id="si_webhook_url" type="url" class="regular-text" value="<?php echo esc_attr($settings['webhook_url']); ?>" /></td>
      </tr>
      <tr>
        <th scope="row"><label for="si_hmac_secret">HMAC / Webhook Secret</label></th>
        <td><input name="si_wp_settings[hmac_secret]" id="si_hmac_secret" type="password" class="regular-text" value="<?php echo esc_attr($settings['hmac_secret']); ?>" autocomplete="off" /></td>
      </tr>
      <tr>
        <th scope="row">Post types</th>
        <td>
          <?php foreach ($post_types as $type) : ?>
            <label style="display:inline-block;margin-right:12px;">
              <input type="checkbox" name="si_wp_settings[post_types][]" value="<?php echo esc_attr($type->name); ?>" <?php checked(in_array($type->name, (array) $settings['post_types'], true)); ?> />
              <?php echo esc_html($type->labels->singular_name); ?>
            </label>
          <?php endforeach; ?>
        </td>
      </tr>
      <tr>
        <th scope="row">Auto-push on publish</th>
        <td>
          <label><input type="checkbox" name="si_wp_settings[auto_push]" value="1" <?php checked(!empty($settings['auto_push'])); ?> /> Send when a selected post type is published</label>
        </td>
      </tr>
    </table>
    <?php submit_button('Save settings'); ?>
  </form>
  <p>
    <button type="button" class="button" id="si-wp-test-btn">Test Connection</button>
    <span id="si-wp-test-msg" class="si-wp-msg"></span>
  </p>
  <h2>Recent delivery log</h2>
  <table class="widefat striped">
    <thead><tr><th>When</th><th>Post</th><th>Mode</th><th>Result</th></tr></thead>
    <tbody>
    <?php if (empty($log)) : ?>
      <tr><td colspan="4">No deliveries yet.</td></tr>
    <?php else : ?>
      <?php foreach ($log as $row) : ?>
        <tr>
          <td><?php echo esc_html(isset($row['at']) ? $row['at'] : ''); ?></td>
          <td><?php echo esc_html(isset($row['title']) ? $row['title'] : ''); ?></td>
          <td><?php echo esc_html(isset($row['mode']) ? $row['mode'] : ''); ?></td>
          <td><?php echo !empty($row['ok']) ? 'Delivered' : 'Failed'; ?></td>
        </tr>
      <?php endforeach; ?>
    <?php endif; ?>
    </tbody>
  </table>
</div>
