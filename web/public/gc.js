// Page-view counting with the self-hosted GoatCounter. /count on this host is
// routed to it by the reverse proxy, so the browser never contacts another
// origin and the CSP stays 'self'. Only the path is sent, as /<host><path> like the
// other sites on this GoatCounter, so instawrapped and iw show apart; the
// export is never read here.
window.goatcounter = {
  path: function (p) { return '/' + location.host + (p === '/' ? '' : p); },
};
