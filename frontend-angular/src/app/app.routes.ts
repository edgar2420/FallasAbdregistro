import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { Api } from './api';
import { TableroPage } from './paginas/tablero';
import { FallasPage } from './paginas/fallas';
import { MaquinariaPage } from './paginas/maquinaria';
import { MaquinaDetallePage } from './paginas/maquina-detalle';
import { UsuariosPage } from './paginas/usuarios';
import { CuentaPage } from './paginas/cuenta';

const soloAdmin = () => inject(Api).esAdmin() || inject(Router).parseUrl('/');

const soloAdminPagina = () => inject(Api).esAdmin() || inject(Router).parseUrl('/fallas');

export const routes: Routes = [
  { path: '', component: TableroPage, canActivate: [soloAdminPagina], title: 'Tablero · Control de Fallas' },
  { path: 'fallas', component: FallasPage, title: 'Fallas técnicas · Control de Fallas' },
  { path: 'maquinaria', component: MaquinariaPage, canActivate: [soloAdminPagina], title: 'Maquinaria · Control de Fallas' },
  { path: 'maquinaria/:id', component: MaquinaDetallePage, canActivate: [soloAdminPagina], title: 'Ficha de máquina · Control de Fallas' },
  { path: 'soluciones', redirectTo: 'maquinaria' },
  { path: 'usuarios', component: UsuariosPage, canActivate: [soloAdmin], title: 'Usuarios · Control de Fallas' },
  { path: 'cuenta', component: CuentaPage, title: 'Mi cuenta · Control de Fallas' },
  { path: '**', redirectTo: '' },
];
