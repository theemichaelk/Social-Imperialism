(function ($) {
  function setMsg($el, text, ok) {
    $el.text(text).toggleClass('ok', !!ok).toggleClass('err', !ok);
  }

  $(document).on('click', '#si-wp-test-btn', function () {
    var $msg = $('#si-wp-test-msg');
    setMsg($msg, 'Testing…', true);
    $.post(SI_WP.ajaxUrl, { action: 'si_wp_test_connection', nonce: SI_WP.nonce })
      .done(function (res) {
        if (res && res.success) setMsg($msg, 'Connected to Social Imperialism.', true);
        else setMsg($msg, (res && res.data && (res.data.error || res.data.status)) || 'Connection failed', false);
      })
      .fail(function () { setMsg($msg, 'Connection failed', false); });
  });

  $(document).on('click', '#si-wp-push-btn', function () {
    var postId = $(this).data('post-id');
    var $msg = $('#si-wp-push-msg');
    setMsg($msg, 'Pushing…', true);
    $.post(SI_WP.ajaxUrl, { action: 'si_wp_push_post', nonce: SI_WP.nonce, postId: postId })
      .done(function (res) {
        if (res && res.success) setMsg($msg, 'Pushed to Social Imperialism.', true);
        else setMsg($msg, 'Push failed. Check webhook settings.', false);
      })
      .fail(function () { setMsg($msg, 'Push failed.', false); });
  });
})(jQuery);
