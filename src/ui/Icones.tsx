import type {ReactNode} from 'react';

const Svg=({children,className}:{children:ReactNode;className?:string})=><svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;

// Controles do shell.
export const IconeBarras=()=><Svg><path d="M4 7h16M4 12h16M4 17h16"/></Svg>;
export const IconeMenu=()=><Svg><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></Svg>;
export const IconeFechar=()=><Svg><path d="M6 6l12 12M18 6L6 18"/></Svg>;
export const IconeSair=()=><Svg><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/></Svg>;
export const IconeVoltar=()=><Svg><path d="M19 12H5M11 6l-6 6 6 6"/></Svg>;
export const IconeSeta=()=><Svg className="mv-seta"><path d="M9 6l6 6-6 6"/></Svg>;
// Módulos.
export const IconeMoveAi=()=><Svg><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></Svg>;
export const IconeManutencao=()=><Svg><path d="M14.5 6.5a4 4 0 0 1 5-3.9l-2.6 2.6 1.9 1.9 2.6-2.6a4 4 0 0 1-5.4 4.8L8 17.3a2.1 2.1 0 1 1-3-3l8-8"/></Svg>;
export const IconeFinanceiro=()=><Svg><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 12h.01M17.5 12h.01"/></Svg>;
export const IconeVendas=()=><Svg><path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6"/></Svg>;
// Grupos de menu.
export const IconeAgenda=()=><Svg><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></Svg>;
export const IconeAgendar=()=><Svg className="mv-icone-botao"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/></Svg>;
export const IconeFiltro=()=><Svg className="mv-icone-botao"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></Svg>;
export const IconeCadastros=()=><Svg><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></Svg>;
export const IconeDocumento=()=><Svg><path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h7"/></Svg>;
export const IconeAlerta=()=><Svg><path d="M12 4l9 16H3zM12 10v4M12 17h.01"/></Svg>;
export const IconeAdministracao=()=><Svg><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></Svg>;
