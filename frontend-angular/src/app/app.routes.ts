import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { Api } from './api';

const soloAdmin = () => inject(Api).esAdmin() || inject(Router).parseUrl('/');

const soloAdminPagina = () => inject(Api).esAdmin() || inject(Router).parseUrl('/fallas');

// Cada página se descarga sólo cuando se visita: el arranque (y la pantalla de ingreso)
// no tiene que bajar y compilar el código de todas las secciones.
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./paginas/tablero').then((m) => m.TableroPage),
    canActivate: [soloAdminPagina],
    title: 'Tablero · Control de Fallas',
  },
  {
    path: 'fallas',
    loadComponent: () => import('./paginas/fallas').then((m) => m.FallasPage),
    title: 'Fallas técnicas · Control de Fallas',
  },
  {
    path: 'maquinaria',
    loadComponent: () => import('./paginas/maquinaria').then((m) => m.MaquinariaPage),
    canActivate: [soloAdminPagina],
    title: 'Maquinaria · Control de Fallas',
  },
  {
    path: 'maquinaria/:id',
    loadComponent: () => import('./paginas/maquina-detalle').then((m) => m.MaquinaDetallePage),
    canActivate: [soloAdminPagina],
    title: 'Ficha de máquina · Control de Fallas',
  },
  { path: 'soluciones', redirectTo: 'maquinaria' },
  {
    path: 'usuarios',
    loadComponent: () => import('./paginas/usuarios').then((m) => m.UsuariosPage),
    canActivate: [soloAdmin],
    title: 'Usuarios · Control de Fallas',
  },
  {
    path: 'cuenta',
    loadComponent: () => import('./paginas/cuenta').then((m) => m.CuentaPage),
    title: 'Mi cuenta · Control de Fallas',
  },
  { path: '**', redirectTo: '' },
];
