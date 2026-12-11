/**
 * Configuração centralizada do logo (ícone do carro no balão).
 *
 *  - LOGO_PATH       → azul, para fundo CLARO (padrão; também usado em links/compartilhamento)
 *  - LOGO_PATH_DARK  → versão clara, para fundo ESCURO (tema escuro)
 */

import logo from '../assets/icon-car.png';
import logoDark from '../assets/icon-car-dark.png';

export const LOGO_PATH = logo;
export const LOGO_PATH_DARK = logoDark;

// Exportar também como default para facilitar imports
export default LOGO_PATH;
