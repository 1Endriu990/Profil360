(() => {
  document.addEventListener('DOMContentLoaded', () => {
    let adminUnlocked = false;
    const originalShowView = window.showView;
    const originalRenderAdmin = window.renderAdmin;

    window.showView = function (view) {
      if (view === 'admin' && typeof owner === 'function' && owner() && !adminUnlocked) {
        const password = window.prompt('Podaj hasło administratora:');
        if (password !== 'admin') {
          if (password !== null && typeof toastMsg === 'function') toastMsg('Nieprawidłowe hasło administratora');
          return;
        }
        adminUnlocked = true;
      }
      return originalShowView(view);
    };

    window.renderAdmin = async function () {
      if (!owner()) return originalRenderAdmin();

      const { data, error } = await db.rpc('list_admin_participants', {
        p_study_id: state.study.id
      });

      originalRenderAdmin();
      if (error) {
        if (typeof toastMsg === 'function') toastMsg('Nie udało się pobrać kodów uczestników');
        return;
      }

      const codes = new Map((data || []).map(person => [person.id, person.code]));
      const cards = [...document.querySelectorAll('#peopleAdmin .person-card')];

      cards.forEach((card, index) => {
        const person = state.people[index];
        const code = person ? codes.get(person.id) : null;
        if (!person || !code) return;

        const info = card.querySelector('.person-top > div');
        if (!info || info.querySelector('.admin-code-line')) return;

        const line = document.createElement('div');
        line.className = 'admin-code-line';
        line.style.marginTop = '9px';
        line.innerHTML = `<span class="small muted">Kod uczestnika:</span> <span class="code">${E(code)}</span> `;

        const copy = document.createElement('button');
        copy.className = 'ghost';
        copy.style.padding = '6px 9px';
        copy.style.marginLeft = '7px';
        copy.textContent = 'Kopiuj kod';
        copy.addEventListener('click', async () => {
          await navigator.clipboard.writeText(code);
          if (typeof toastMsg === 'function') toastMsg(`Skopiowano kod dla: ${person.name}`);
        });

        line.appendChild(copy);
        info.appendChild(line);
      });
    };

    window.setupReports = async function () {
      fillSelect(reportPerson, state.targetId);
      aiButton.classList.toggle('hidden', !owner());
      const printButton = aiButton.parentElement?.querySelector('button.secondary');
      if (printButton) printButton.classList.toggle('hidden', !owner());
      await window.renderReport();
    };

    window.renderReport = async function () {
      const targetId = reportPerson.value;
      const person = state.people.find(x => x.id === targetId);

      if (owner()) {
        const rows = state.responses.filter(x => x.target_id === targetId);
        const by = {};
        rows.forEach(x => {
          const respondentName = state.people.find(y => y.id === x.respondent_id)?.name || '?';
          by[respondentName] = (by[respondentName] || 0) + 1;
        });
        report.innerHTML = `<h3>${E(person?.name || '')}</h3><p><b>${rows.length}</b> zapisanych odpowiedzi od <b>${Object.keys(by).length}</b> osób.</p>` +
          (Object.keys(by).length
            ? '<table><tr><th>Oceniający</th><th>Liczba odpowiedzi</th></tr>' + Object.entries(by).map(([k, v]) => `<tr><td>${E(k)}</td><td>${v}</td></tr>`).join('') + '</table>'
            : '<div class="empty">Brak danych.</div>');
        return;
      }

      report.innerHTML = '<div class="empty">Wczytywanie postępu…</div>';
      const { data, error } = await db.rpc('get_completion_counts', { p_study_id: state.study.id });
      if (error) {
        report.innerHTML = '<div class="empty">Nie udało się wczytać postępu.</div>';
        return;
      }
      const row = (data || []).find(x => x.target_id === targetId);
      const completed = Number(row?.completed_count || 0);
      report.innerHTML = `<h3>${E(person?.name || '')}</h3><div class="notice"><b>${completed}</b> ${completed === 1 ? 'osoba ukończyła' : 'osób ukończyło'} pełny test na temat tej osoby.</div><p class="small muted">Treść odpowiedzi i tożsamość oceniających są prywatne.</p>`;
    };
  });
})();
