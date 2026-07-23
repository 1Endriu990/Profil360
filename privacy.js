(() => {
  document.addEventListener('DOMContentLoaded', () => {
    let adminUnlocked = false;
    const originalShowView = window.showView;
    const originalRenderAdmin = window.renderAdmin;

    const addFormRow = document.querySelector('#newPersonName')?.parentElement;
    if (addFormRow && !document.getElementById('newPersonEmail')) {
      const email = document.createElement('input');
      email.id = 'newPersonEmail';
      email.type = 'email';
      email.placeholder = 'E-mail uczestnika';
      email.style.flex = '1';
      email.style.minWidth = '240px';
      addFormRow.insertBefore(email, addFormRow.querySelector('button'));
    }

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

    window.addPerson = async function () {
      try {
        const name = newPersonName.value.trim();
        const email = document.getElementById('newPersonEmail')?.value.trim() || '';
        const q = await db.rpc('add_participant_with_email', {
          p_study_id: state.study.id,
          p_name: name,
          p_email: email
        });
        if (q.error) throw q.error;

        let inviteStatus = '';
        if (email) {
          const sent = await db.functions.invoke('send-participant-invite', {
            body: { participant_id: q.data.participant_id, invite_url: inviteUrl() }
          });
          if (sent.error || sent.data?.error) {
            inviteStatus = '<br><span class="small">Osoba została dodana, ale wysyłka e-mail się nie udała.</span>';
          } else if (sent.data?.sent) {
            inviteStatus = `<br><span class="small">Zaproszenie wysłano na ${E(email)}.</span>`;
          } else {
            inviteStatus = '<br><span class="small">Osoba została dodana. Automatyczna wysyłka czeka na konfigurację usługi e-mail.</span>';
          }
        }

        newCodeBox.classList.remove('hidden');
        newCodeBox.innerHTML = `Dodano <b>${E(q.data.name)}</b>. Kod: <span class="code">${E(q.data.code)}</span>${inviteStatus}`;
        newPersonName.value = '';
        const emailInput = document.getElementById('newPersonEmail');
        if (emailInput) emailInput.value = '';
        await refresh();
        await window.renderAdmin();
      } catch (e) {
        toastMsg(e.message);
      }
    };

    window.renderAdmin = async function () {
      if (!owner()) return originalRenderAdmin();
      const { data, error } = await db.rpc('list_admin_participants', { p_study_id: state.study.id });
      originalRenderAdmin();
      if (error) {
        if (typeof toastMsg === 'function') toastMsg('Nie udało się pobrać danych uczestników');
        return;
      }

      const details = new Map((data || []).map(person => [person.id, person]));
      const cards = [...document.querySelectorAll('#peopleAdmin .person-card')];
      cards.forEach((card, index) => {
        const person = state.people[index];
        const detail = person ? details.get(person.id) : null;
        if (!person || !detail) return;
        const info = card.querySelector('.person-top > div');
        if (!info) return;

        if (detail.email && !info.querySelector('.admin-email-line')) {
          const emailLine = document.createElement('div');
          emailLine.className = 'admin-email-line small muted';
          emailLine.style.marginTop = '6px';
          emailLine.textContent = `E-mail: ${detail.email}`;
          info.appendChild(emailLine);
        }

        if (detail.code && !info.querySelector('.admin-code-line')) {
          const line = document.createElement('div');
          line.className = 'admin-code-line';
          line.style.marginTop = '9px';
          line.innerHTML = `<span class="small muted">Kod uczestnika:</span> <span class="code">${E(detail.code)}</span> `;
          const copy = document.createElement('button');
          copy.className = 'ghost';
          copy.style.padding = '6px 9px';
          copy.style.marginLeft = '7px';
          copy.textContent = 'Kopiuj kod';
          copy.addEventListener('click', async () => {
            await navigator.clipboard.writeText(detail.code);
            toastMsg(`Skopiowano kod dla: ${person.name}`);
          });
          line.appendChild(copy);
          info.appendChild(line);
        }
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