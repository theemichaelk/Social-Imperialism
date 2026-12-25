(function () {
  function shareUrl(network, url, title) {
    var encoded = encodeURIComponent(url);
    var text = encodeURIComponent(title || '');
    if (network === 'twitter') return 'https://twitter.com/intent/tweet?url=' + encoded + '&text=' + text;
    if (network === 'facebook') return 'https://www.facebook.com/sharer/sharer.php?u=' + encoded;
    if (network === 'linkedin') return 'https://www.linkedin.com/sharing/share-offsite/?url=' + encoded;
    return url;
  }

  document.querySelectorAll('[data-si-widget]').forEach(function (root) {
    var productUrl = root.getAttribute('data-product-url') || window.location.href;
    var productTitle = root.getAttribute('data-product-title') || document.title;
    root.querySelectorAll('[data-si-share]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        window.open(shareUrl(link.getAttribute('data-si-share'), productUrl, productTitle), '_blank', 'noopener');
      });
    });

    var form = root.querySelector('[data-si-lead-form]');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var status = root.querySelector('[data-si-lead-status]');
      var email = (form.querySelector('input[name="email"]') || {}).value || '';
      var endpoint = root.getAttribute('data-lead-endpoint');
      if (!endpoint) {
        if (status) { status.hidden = false; status.textContent = 'Add a Social Imperialism inbound URL in the block settings.'; }
        return;
      }
      var headers = { 'Content-Type': 'application/json' };
      var secret = root.getAttribute('data-webhook-secret');
      if (secret) headers['X-SI-Webhook-Secret'] = secret;
      fetch(endpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
          event: 'shopify.lead',
          source: 'shopify-theme',
          data: {
            email: email,
            shop: root.getAttribute('data-shop'),
            productTitle: productTitle,
            productUrl: productUrl
          }
        })
      }).then(function (res) {
        if (status) {
          status.hidden = false;
          status.textContent = res.ok ? 'Thanks — you are on the list.' : 'Could not send. Try again.';
        }
      }).catch(function () {
        if (status) { status.hidden = false; status.textContent = 'Could not send. Try again.'; }
      });
    });
  });
})();
