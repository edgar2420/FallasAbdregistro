import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Falla, Maquina } from '../modelos';
import { colorDepartamento, consulta } from '../util';
import { Paginador, paginar } from '../componentes/paginador';

@Component({
  selector: 'app-tablero-page',
  imports: [FormsModule, RouterLink, Paginador],
  template: `
    <div class="module-title">
      <div>
        <span class="eyebrow">Planta / Equipos</span>
        <h1>Maquinaria de planta</h1>
        <p>Escribe el código o el nombre del equipo, o haz clic en una ficha para ver sus fallas y soluciones.</p>
      </div>
    </div>

    <form class="module-card filtros tablero-filtros" role="search" (submit)="$event.preventDefault(); ir()">
      <input type="search" class="buscador" autocomplete="off" autocapitalize="characters"
             placeholder="Código (AM-015-01), equipo, área o Ref. POE" aria-label="Buscar equipo"
             [(ngModel)]="q" name="q" (ngModelChange)="pagina.set(1)">
      <select aria-label="Filtrar por departamento" [(ngModel)]="departamento" name="departamento" (ngModelChange)="pagina.set(1)">
        <option value="">Todos los departamentos</option>
        @for (d of departamentos(); track d) {
          <option>{{ d }}</option>
        }
      </select>
      <select aria-label="Filtrar por área" [(ngModel)]="area" name="area" (ngModelChange)="pagina.set(1)">
        <option value="">Todas las áreas</option>
        @for (a of areas(); track a) {
          <option>{{ a }}</option>
        }
      </select>
      <span class="contador">{{ visibles().length }} de {{ maquinas().length }} equipos</span>
    </form>

    @if (leyenda().length > 1) {
      <div class="leyenda-deptos" role="group" aria-label="Departamentos">
        @for (d of leyenda(); track d.nombre) {
          <button type="button" class="depto-chip" [style.--dep]="d.color" [class.activo]="departamento() === d.nombre"
                  [attr.aria-pressed]="departamento() === d.nombre"
                  (click)="departamento.set(departamento() === d.nombre ? '' : d.nombre); pagina.set(1)">
            <span class="depto-punto" aria-hidden="true"></span>{{ d.nombre }}<span class="depto-n">{{ d.n }}</span>
          </button>
        }
      </div>
    }

    @if (error) {
      <p class="form-error" role="alert">{{ error }}</p>
    }

    <section class="placas">
      @for (m of paginadas(); track m.id) {
        <a class="placa" [routerLink]="['/maquinaria', m.id]" [style.--dep]="color(m.departamento)">
          <div class="placa-foto">
            @if (m.foto_id) {
              <img [src]="api.urlMiniatura(m.foto_id)" [alt]="m.nombre" loading="lazy" decoding="async"
                   (error)="sinFoto.add(m.id)" [class.oculta]="sinFoto.has(m.id)">
            }
            @if (!m.foto_id || sinFoto.has(m.id)) {
              <svg class="icon" aria-hidden="true"><use href="#i-machine"></use></svg>
            }
          </div>
          <header class="placa-head">
            @if (m.fallas_abiertas) {
              <span class="placa-alerta">{{ m.fallas_abiertas }} sin solución</span>
            }
          </header>
          <h2>{{ m.nombre }}</h2>
          <span class="placa-depto"><span class="depto-punto" aria-hidden="true"></span>{{ m.departamento || 'Sin departamento' }}</span>
          <dl>
            <div class="completa"><dt>Tensión de alimentación</dt><dd [title]="m.tension || ''">{{ m.tension || '—' }}</dd></div>
            <div><dt>Corriente nominal</dt><dd>{{ m.corriente || '—' }}</dd></div>
            <div><dt>Potencia</dt><dd>{{ m.potencia || '—' }}</dd></div>
          </dl>
          <footer class="placa-pie">
            <span>{{ m.total_fallas }} falla{{ m.total_fallas === 1 ? '' : 's' }} registrada{{ m.total_fallas === 1 ? '' : 's' }}</span>
            <span class="placa-ver">Ver ficha →</span>
          </footer>
        </a>
      } @empty {
        <div class="module-card vacio">
          @if (cargando) {
            <p class="muted">Cargando equipos…</p>
          } @else if (maquinas().length) {
            <p class="muted">Ningún equipo coincide con «{{ q() }}».</p>
            @if (q().trim()) {
              <a class="primary" routerLink="/fallas" [queryParams]="{ q: q().trim() }">Buscar «{{ q().trim() }}» en las fallas</a>
            }
          } @else {
            <p class="muted">Todavía no hay equipos registrados.</p>
            @if (api.esAdmin()) {
              <a class="primary" routerLink="/maquinaria">Registrar el primer equipo</a>
            }
          }
        </div>
      }
    </section>
    <app-paginador [total]="visibles().length" [pagina]="pagina()" [porPagina]="porPagina()" [opciones]="[12, 24, 48]"
                   (cambio)="pagina.set($event.pagina); porPagina.set($event.porPagina)" />
  `,
})
export class TableroPage implements OnInit {
  protected readonly api = inject(Api);
  private router = inject(Router);

  readonly maquinas = signal<Maquina[]>([]);
  readonly q = signal('');
  readonly area = signal('');
  readonly departamento = signal('');
  readonly pagina = signal(1);
  readonly porPagina = signal(12);
  error = '';
  cargando = true;
  readonly sinFoto = new Set<number>();
  readonly color = colorDepartamento;

  // Derivados memoizados: antes eran getters que recorrían todas las máquinas varias veces
  // en cada ciclo de detección de cambios.
  private readonly indice = computed(() =>
    this.maquinas().map((m) => ({
      m,
      texto: [m.codigo, m.nombre, m.area, m.departamento, m.poe, m.modelo].filter(Boolean).join(' ').toLowerCase(),
    })),
  );
  readonly areas = computed(() =>
    [...new Set(this.maquinas().map((m) => m.area).filter((a): a is string => !!a))].sort(),
  );
  readonly departamentos = computed(() =>
    [...new Set(this.maquinas().map((m) => m.departamento).filter((d): d is string => !!d))].sort(),
  );
  readonly leyenda = computed(() => {
    const cuenta = new Map<string, number>();
    for (const m of this.maquinas()) {
      const d = m.departamento || 'Sin departamento';
      cuenta.set(d, (cuenta.get(d) ?? 0) + 1);
    }
    return [...cuenta].sort((a, b) => a[0].localeCompare(b[0])).map(([nombre, n]) => ({
      nombre, n, color: colorDepartamento(nombre === 'Sin departamento' ? '' : nombre),
    }));
  });
  readonly visibles = computed(() => {
    const q = this.q().trim().toLowerCase();
    const area = this.area();
    const depto = this.departamento();
    return this.indice()
      .filter(({ m, texto }) =>
        (!area || m.area === area) &&
        (!depto || (m.departamento || 'Sin departamento') === depto) &&
        (!q || texto.includes(q)))
      .map(({ m }) => m);
  });
  readonly paginadas = computed(() => paginar(this.visibles(), this.pagina(), this.porPagina()));

  async ngOnInit() {
    try {
      this.maquinas.set(await this.api.get<Maquina[]>('/maquinas'));
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudieron cargar los equipos');
    } finally {
      this.cargando = false;
    }
  }

  async ir() {
    const q = this.q().trim().toUpperCase();
    if (!q) return;
    const visibles = this.visibles();
    const exacta = this.maquinas().find((m) => m.codigo?.toUpperCase() === q);
    const unica = visibles.length === 1 ? visibles[0] : null;
    if (exacta || unica) {
      await this.router.navigate(['/maquinaria', (exacta ?? unica)!.id]);
      return;
    }
    try {
      const { items } = await this.api.lista<Falla>(`/fallas${consulta({ q, limite: 50 })}`);
      const falla = items.find((f) => f.codigo.toUpperCase() === q);
      if (falla) {
        await this.router.navigate(['/maquinaria', falla.maquina_id], { queryParams: { falla: falla.id } });
        return;
      }
    } catch {
    }
    if (!visibles.length) await this.router.navigate(['/fallas'], { queryParams: { q: this.q().trim() } });
  }
}
