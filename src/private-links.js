// A fragment stays out of the request path. Old bookmarks using the query
// value still work, and both formats are removed before showing the prompt.
export function invitation(base,code,lanHost){
  const url=new URL(base);
  url.search='';url.hash='room='+code;
  if(lanHost&&['127.0.0.1','localhost'].includes(url.hostname)&&
      /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(lanHost)&&
      /^\d{1,3}(\.\d{1,3}){3}$/.test(lanHost))url.hostname=lanHost;
  return url;
}

export function takeInvite(){
  const url=new URL(location.href);
  const hash=new URLSearchParams(url.hash.slice(1));
  const raw=hash.get('room')??url.searchParams.get('room');
  if(raw==null)return '';
  url.searchParams.delete('room');
  if(hash.has('room'))url.hash='';
  history.replaceState(null,'',url);
  const code=raw.trim().toUpperCase();
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code)?code:'';
}
