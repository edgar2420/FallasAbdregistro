import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Maquina } from '../modelos';
import { MaquinaForm } from '../componentes/maquina-form';
import { Modal } from '../componentes/modal';
import { Paginador } from '../componentes/paginador';
import { POR_PAGINA } from '../limites';
import { conPausa, consulta } from '../util';

@Component({
  selector: 'app-maquinaria-page',
  imports: [FormsModule, RouterLink, MaquinaForm, Modal, Paginador],
  template: `
    <div class="module-title">
      <div>
        <span class="eyebrow">Activos / Planta</span>
        <h1>Maquinaria</h1>
        <p>Haz clic en una máquina para ver su ficha técnica, sus fotos y la tabla de fallas con su solución.</p>
      </div>
      @if (api.esAdmin()) {
        <div class="row-actions">
          <button class="primary" type="button" (click)="creando = true">
            <svg class="icon" aria-hidden="true"><use href="#i-plus"></use></svg>Nueva máquina
          </button>
        </div>
      }
    </div>

    @if (error) {
      <p class="form-error" role="alert">{{ error }}</p>
    }

    @if (creando) {
      <app-modal titulo="Nueva máquina" subtitulo="Datos de la placa y ficha técnica" (cerrar)="creando = false">
        <app-maquina-form (guardado)="creada($event)" (cancelar)="creando = false" />
      </app-modal>
    }

    <section class="module-card filtros">
      <input type="search" class="buscador" placeholder="Buscar por código, equipo, área o Ref. POE"
             aria-label="Buscar máquina por código o nombre" [(ngModel)]="q" (ngModelChange)="buscarConPausa()">
      <select aria-label="Filtrar por departamento" [(ngModel)]="departamento" (ngModelChange)="buscar()">
        <option value="">Todos los departamentos</option>
        @for (d of departamentos; track d) {
          <option>{{ d }}</option>
        }
      </select>
      <span class="contador">{{ total }} {{ total === 1 ? 'máquina' : 'máquinas' }}</span>
    </section>

    <section class="module-card tabla-card">
      <div class="tabla-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Equipo</th>
              <th>Código</th>
              <th class="opcional">Departamento</th>
              <th>Área</th>
              <th class="opcional">Capacidad</th>
              <th class="opcional">Ref. (POE)</th>
              <th class="num">Fallas</th>
            </tr>
          </thead>
          <tbody>
            @for (m of items; track m.id) {
              <tr class="clicable" tabindex="0" (click)="abrir(m)" (keydown.enter)="abrir(m)">
                <td>
                  <strong>{{ m.nombre }}</strong>
                  <small class="subline">Modelo {{ m.modelo || '—' }} · Marca {{ m.marca || '—' }}</small>
                </td>
                <td>
                  <a class="codigo" [routerLink]="['/maquinaria', m.id]" (click)="$event.stopPropagation()">
                    @if (m.codigo) { {{ m.codigo }} } @else { <span class="tag blue">Sin código</span> }
                  </a>
                </td>
                <td class="opcional">{{ m.departamento || '—' }}</td>
                <td>{{ m.area || '—' }}</td>
                <td class="opcional">{{ m.capacidad || '—' }}</td>
                <td class="poe opcional">{{ m.poe || '—' }}</td>
                <td class="num">{{ m.total_fallas }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="7" class="muted">
                  {{ cargando ? 'Cargando maquinaria…' : 'No hay máquinas que coincidan con la búsqueda' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <app-paginador [total]="total" [pagina]="pagina" [porPagina]="porPagina"
                     (cambio)="cambiarPagina($event.pagina, $event.porPagina)" />
    </section>
  `,
})
export class MaquinariaPage implements OnInit {
  protected readonly api = inject(Api);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  items: Maquina[] = [];
  departamentos: string[] = [];
  total = 0;
  private pedido = 0;
  q = '';
  departamento = '';
  pagina = 1;
  porPagina = POR_PAGINA[1];
  error = '';
  cargando = true;
  creando = false;

  readonly buscarConPausa = conPausa(() => this.buscar());

  buscar() {
    this.pagina = 1;
    void this.cargar();
  }

  cambiarPagina(pagina: number, porPagina: number) {
    this.pagina = pagina;
    this.porPagina = porPagina;
    void this.cargar();
  }

  async ngOnInit() {
    this.q = this.route.snapshot.queryParamMap.get('q') ?? '';
    await Promise.all([this.cargar(), this.cargarDepartamentos()]);
  }

  /** Los departamentos cambian poco: se piden una vez al entrar. */
  private async cargarDepartamentos() {
    try {
      const opciones = await this.api.get<{ departamentos: string[] }>('/maquinas/filtros');
      this.departamentos = opciones.departamentos;
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudieron cargar los filtros');
    }
  }

  async cargar() {
    const pedido = ++this.pedido;
    this.cargando = true;
    try {
      const filtros = { q: this.q, departamento: this.departamento, limite: this.porPagina, pagina: this.pagina };
      const lista = await this.api.lista<Maquina>(`/maquinas${consulta(filtros)}`);
      if (pedido !== this.pedido) return;
      this.items = lista.items;
      this.total = lista.total;
      this.error = '';
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo cargar la maquinaria');
    } finally {
      if (pedido === this.pedido) this.cargando = false;
    }
  }

  abrir(m: Maquina) {
    void this.router.navigate(['/maquinaria', m.id]);
  }

  creada(m: Maquina) {
    this.creando = false;
    this.abrir(m);
  }
}
