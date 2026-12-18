import React from 'react';
import { createRoot } from 'react-dom/client';
import WorkspaceApp from './workspace-app';
import { savedLang, setLang } from './thai-translation';

const token=document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content??'';
const nativeFetch=window.fetch.bind(window);
window.fetch=(input,init={})=>{const method=(init.method??'GET').toUpperCase();const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;const sameOrigin=new URL(url,location.href).origin===location.origin;if(sameOrigin&&!['GET','HEAD','OPTIONS'].includes(method)){const headers=new Headers(init.headers);headers.set('X-CSRF-TOKEN',token);headers.set('X-Requested-With','XMLHttpRequest');init={...init,headers};}return nativeFetch(input,init);};
setLang(savedLang());
const root=document.getElementById('root')!;const user=JSON.parse(root.dataset.user??'{}');createRoot(root).render(<WorkspaceApp authenticatedUser={user}/>);
