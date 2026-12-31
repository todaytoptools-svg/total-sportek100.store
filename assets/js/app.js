/**
 * Soccer100.site | Main Application Script
 * - Fetches live matches from https://flyembed-panel.pages.dev/flyembed/matches
 * - Groups fixtures by league with search & sport/league category filters
 * - Controls scroll-hiding 728x90 header ad and sticky 728x90 footer ad toggle
 * - Powers the 10-item FAQ accordion and watch.html iframe player
 */

(() => {
  'use strict';

  const MATCHES_API_URL = 'https://flyembed-panel.pages.dev/flyembed/matches';
  const CACHE_KEY = 'lsp_matches_cache_v1';
  const POPADS_LAST_TS_KEY = 'lsp_popads_last_ts';

  /* ------------------------------------------------------------------------
     PopAds / Direct-Link Ad Placement Configuration
     - Option A (Link-Click PopAds): Paste your PopAds / Direct Link URL in
       `directUrl`. When a user clicks any link or match, the ad opens first
       and then the clicked page loads.
     - Option B (PopAds JS Tag): Either set `scriptUrl` below OR paste your
       full PopAds <script> tag into the HTML comment slot before </body>.
     ------------------------------------------------------------------------ */
  const POPADS_CONFIG = {
    enabled: true,
    directUrl: 'https://asiafilm.org/4/929d3dfd6016b1885fffcd2323125755',
    scriptUrl: '', // OPTIONAL: PASTE POPADS EXTERNAL SCRIPT SRC HERE
    cooldownSeconds: 0, // 0 = trigger on every link click; e.g. 60 = max once per 60 seconds
  };

  /* ------------------------------------------------------------------------
     Player Center 300x250 Ad Overlay Configuration (watch.html only)
     - Automatically visible at the center of the player when opened
     - Clicking the 300x250 ad opens `popUrl` (or `POPADS_CONFIG.directUrl`)
     - Clicking the small corner (×) button hides it and re-shows after 5 min
     ------------------------------------------------------------------------ */
  const PLAYER_OVERLAY_AD_CONFIG = {
    enabled: true,
    popUrl: 'https://asiafilm.org/4/929d3dfd6016b1885fffcd2323125755',
    reappearMinutes: 5,
  };

  const FALLBACK_SVG =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#e2e8f0"/><circle cx="16" cy="16" r="7" fill="#94a3b8"/></svg>'
    );

  // Sport category mapping for single-line quick tabs
  const SPORT_GROUPS = [
    { key: 'ALL', label: 'All' },
    {
      key: 'SOCCER',
      label: 'Soccer',
      match: (league) =>
        /premier league|championship|liga|serie a|bundesliga|ligue 1|champions|europa|mls|soccer|portugal|fa cup|carabao/i.test(
          league
        ),
    },
    { key: 'NBA', label: 'NBA', match: (league) => /\bnba\b|wnba|ncaa basketball/i.test(league) },
    { key: 'NFL', label: 'NFL/RedZone', match: (league) => /\bnfl\b|redzone/i.test(league) },
    { key: 'NCAAF', label: 'CFB/NCAAF', match: (league) => /ncaaf|cfb|college football/i.test(league) },
    { key: 'NHL', label: 'NHL', match: (league) => /\bnhl\b|hockey/i.test(league) },
    { key: 'MLB', label: 'MLB', match: (league) => /\bmlb\b|baseball/i.test(league) },
    {
      key: 'MMA',
      label: 'MMA/Boxing',
      match: (league) => /ufc|mma|boxing|bellator|pfl/i.test(league),
    },
  ];

  let allMatches = [];
  let activeCategory = 'SOCCER';
  let searchQuery = '';

  /* ------------------------------------------------------------------------
     Utility Helpers
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMatchDateTime(dateStr, timeStr) {
    if (!dateStr && !timeStr) return { clock: 'TBD', dateLabel: '', isLive: false };
    try {
      const iso = `${dateStr || new Date().toISOString().slice(0, 10)}T${timeStr || '00:00'}:00Z`;
      const parsed = new Date(iso);
      if (Number.isNaN(parsed.getTime())) {
        return { clock: timeStr || 'TBD', dateLabel: dateStr || '', isLive: false };
      }
      const now = Date.now();
      const diffMins = (now - parsed.getTime()) / 60000;
      const isLive = diffMins >= -10 && diffMins <= 160;

      const clock = parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const dateLabel = parsed.toLocaleDateString([], { month: 'short', day: 'numeric' });
      return { clock, dateLabel, isLive };
    } catch {
      return { clock: timeStr || 'TBD', dateLabel: dateStr || '', isLive: false };
    }
  }

  function saveCache(matches) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), matches }));
    } catch {
      // Ignore storage quota errors
    }
  }

  function loadCache() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed?.matches) ? parsed.matches : null;
    } catch {
      return null;
    }
  }

  async function fetchMatches(forceRefresh = false) {
    // Use a simple GET request (no custom headers or cache options) so browsers do NOT trigger an OPTIONS preflight
    const url = forceRefresh ? `${MATCHES_API_URL}?_=${Date.now()}` : MATCHES_API_URL;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    const matches = Array.isArray(data?.matches) ? data.matches : [];
    saveCache(matches);
    return matches;
  }

  /* ------------------------------------------------------------------------
     Header Ad Scroll-Hide & Sticky Footer Ad Toggle & Mobile Nav
     ------------------------------------------------------------------------ */
  function initGlobalUI() {
    const headerAd = document.getElementById('headerAdBar');
    if (headerAd) {
      let lastHidden = false;
      const onScroll = () => {
        const y = window.scrollY || window.pageYOffset || 0;
        if (y > 40 && !lastHidden) {
          headerAd.classList.add('is-hidden');
          lastHidden = true;
        } else if (y <= 12 && lastHidden) {
          headerAd.classList.remove('is-hidden');
          lastHidden = false;
        }
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    const footerAd = document.getElementById('stickyFooterAd');
    const footerAdToggle = document.getElementById('footerAdToggle');
    if (footerAd && footerAdToggle) {
      footerAdToggle.addEventListener('click', () => {
        const minimized = footerAd.classList.toggle('is-minimized');
        footerAdToggle.textContent = minimized ? 'Show Ad' : 'Hide Ad';
        footerAdToggle.setAttribute('aria-expanded', String(!minimized));
      });
    }

    const navToggle = document.getElementById('navToggle');
    const mainNav = document.getElementById('mainNav');
    if (navToggle && mainNav) {
      navToggle.addEventListener('click', () => {
        const open = mainNav.classList.toggle('open');
        navToggle.setAttribute('aria-expanded', String(open));
      });
    }

    // FAQ Accordion
    const faqItems = document.querySelectorAll('.faq-item');
    faqItems.forEach((item) => {
      const btn = item.querySelector('.faq-question');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        item.classList.toggle('open', !isOpen);
        btn.setAttribute('aria-expanded', String(!isOpen));
      });
    });

    // Local timezone label
    const tzEl = document.getElementById('localTimezoneLabel');
    if (tzEl) {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';
        tzEl.textContent = `Schedule Times: ${tz}`;
      } catch {
        tzEl.textContent = 'Schedule Times: Local Time';
      }
    }
  }

  /* ------------------------------------------------------------------------
     Index Page: Match Directory Rendering & Filtering
     ------------------------------------------------------------------------ */
  function matchesCategory(match, categoryKey) {
    if (categoryKey === 'ALL') return true;
    const group = SPORT_GROUPS.find((g) => g.key === categoryKey);
    if (group && group.match) {
      return group.match(match.league || '');
    }
    return (match.league || '').toLowerCase() === categoryKey.toLowerCase();
  }

  function renderCategoryPills() {
    const container = document.getElementById('categoryPills');
    if (!container) return;

    const buttonsHtml = SPORT_GROUPS.map((group) => {
      const count =
        group.key === 'ALL'
          ? allMatches.length
          : allMatches.filter((m) => group.match(m.league || '')).length;
      const activeClass = activeCategory === group.key ? 'active' : '';
      return `<button type="button" class="cat-pill ${activeClass}" data-cat="${escapeHtml(
        group.key
      )}">${escapeHtml(group.label)} <span class="cat-count">(${count})</span></button>`;
    }).join('');

    container.innerHTML = buttonsHtml;

    container.querySelectorAll('.cat-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.getAttribute('data-cat') || 'ALL';
        renderCategoryPills();
        renderMatchesBoard();
      });
    });
  }

  function renderMatchesBoard() {
    const board = document.getElementById('matchesBoard');
    const topCount = document.getElementById('liveMatchCount');
    if (!board) return;

    // Show static Saturday & Sunday Soccer cards only on default SOCCER tab
    const showStaticSoccer = activeCategory === 'SOCCER';
    document.querySelectorAll('.soccer-wk-card').forEach((card) => {
      card.style.display = showStaticSoccer ? '' : 'none';
    });

    if (topCount) {
      topCount.textContent = `${allMatches.length} Matches Today`;
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = allMatches.filter((m) => {
      if (!matchesCategory(m, activeCategory)) return false;
      if (!q) return true;
      const hay = `${m.league || ''} ${m.teamOne || ''} ${m.teamTwo || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      board.innerHTML = '';
      board.style.display = 'none';
      return;
    }
    board.style.display = '';

    // Group by league preserving API order
    const leagueMap = new Map();
    filtered.forEach((match) => {
      const leagueName = match.league || 'Other Sports';
      if (!leagueMap.has(leagueName)) {
        leagueMap.set(leagueName, {
          name: leagueName,
          logo: match.leagueLogo || FALLBACK_SVG,
          items: [],
        });
      }
      leagueMap.get(leagueName).items.push(match);
    });

    const html = Array.from(leagueMap.values())
      .map((group) => {
        const rowsHtml = group.items
          .map((match) => {
            const { clock, dateLabel, isLive } = formatMatchDateTime(match.date, match.time);
            const watchUrl = `watch.html?id=${encodeURIComponent(match.id)}`;
            const statusBadge = isLive
              ? `<span class="badge-live"><span class="pulse-dot"></span>Live</span>`
              : `<span class="badge-upcoming">HD Stream</span>`;

            return `
              <a class="match-row" href="${watchUrl}" data-match-id="${escapeHtml(match.id)}">
                <div class="match-time-col">
                  <span class="match-clock">${escapeHtml(clock)}</span>
                  <span class="match-date-sub">${escapeHtml(dateLabel)}</span>
                  ${statusBadge}
                </div>
                <div class="match-teams-col">
                  <div class="team-line">
                    <img class="team-logo" src="${escapeHtml(match.teamOneLogo || FALLBACK_SVG)}" alt="${escapeHtml(
              match.teamOne
            )}" loading="lazy" onerror="this.src='${FALLBACK_SVG}'" />
                    <span class="team-name">${escapeHtml(match.teamOne)}</span>
                  </div>
                  <div class="team-line">
                    <img class="team-logo" src="${escapeHtml(match.teamTwoLogo || FALLBACK_SVG)}" alt="${escapeHtml(
              match.teamTwo
            )}" loading="lazy" onerror="this.src='${FALLBACK_SVG}'" />
                    <span class="team-name">${escapeHtml(match.teamTwo)}</span>
                  </div>
                </div>
                <div class="match-cta-col">
                  <span class="feed-badge">HD Feed</span>
                  <span class="btn-watch">Watch Live</span>
                </div>
              </a>
            `;
          })
          .join('');

        return `
          <section class="league-group" aria-label="${escapeHtml(group.name)} matches">
            <header class="league-header">
              <div class="league-title-wrap">
                <img class="league-logo" src="${escapeHtml(group.logo)}" alt="${escapeHtml(
          group.name
        )}" loading="lazy" onerror="this.src='${FALLBACK_SVG}'" />
                <h2 class="league-name">${escapeHtml(group.name)}</h2>
              </div>
              <span class="league-count-badge">${group.items.length} ${
          group.items.length === 1 ? 'Game' : 'Games'
        }</span>
            </header>
            <div class="match-list">${rowsHtml}</div>
          </section>
        `;
      })
      .join('');

    board.innerHTML = html;
  }

  async function initDirectoryPage() {
    const board = document.getElementById('matchesBoard');
    if (!board) return;

    const searchInput = document.getElementById('matchSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value || '';
        renderMatchesBoard();
      });
    }

    const refreshBtn = document.getElementById('refreshMatchesBtn');
    const loadAndRender = async (force = false) => {
      if (refreshBtn) {
        refreshBtn.disabled = true;
        refreshBtn.textContent = 'Refreshing...';
      }
      try {
        allMatches = await fetchMatches(force);
        renderCategoryPills();
        renderMatchesBoard();
      } catch (err) {
        const cached = loadCache();
        if (cached && cached.length) {
          allMatches = cached;
          renderCategoryPills();
          renderMatchesBoard();
        } else {
          board.innerHTML = `
            <div class="empty-state">
              <p><strong>Unable to load live fixtures right now.</strong></p>
              <p>Error: ${escapeHtml(err.message)}. Please check your connection and click Refresh.</p>
            </div>
          `;
        }
      } finally {
        if (refreshBtn) {
          refreshBtn.disabled = false;
          refreshBtn.textContent = 'Refresh Schedule';
        }
      }
    };

    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => loadAndRender(true));
    }

    await loadAndRender(false);
  }

  /* ------------------------------------------------------------------------
     Watch Page: Dynamic Match-Specific SEO Article Generator
     ------------------------------------------------------------------------ */
  function getSportContext(league) {
    const l = (league || '').toLowerCase();
    if (/nba|wnba|basketball/.test(l)) {
      return {
        sportLabel: 'basketball',
        actionLabel: 'tip-off',
        spotlightKw: 'nba streams methstreams',
        highlightLine:
          'From opening tip-off through fourth-quarter crunch time, hardwood fans tracking <strong>nba streams methstreams</strong> can follow every possession without switching tabs.',
      };
    }
    if (/nfl|redzone/.test(l)) {
      return {
        sportLabel: 'pro football',
        actionLabel: 'kickoff',
        spotlightKw: 'nfl streams methstreams',
        highlightLine:
          'Gridiron fans searching for <strong>nfl streams methstreams</strong>, <strong>methstreams.com nfl</strong>, and <strong>redzone methstreams</strong> get instant access to every snap and red-zone drive.',
      };
    }
    if (/ncaaf|cfb|college/.test(l)) {
      return {
        sportLabel: 'college football',
        actionLabel: 'kickoff',
        spotlightKw: 'cfb methstreams',
        highlightLine:
          'College football supporters following <strong>cfb methstreams</strong> bowl games and rivalry Saturdays can lock into every drive and stadium atmosphere right here.',
      };
    }
    if (/mlb|baseball/.test(l)) {
      return {
        sportLabel: 'baseball',
        actionLabel: 'first pitch',
        spotlightKw: 'mlbstreams',
        highlightLine:
          'Diamond enthusiasts looking for reliable <strong>mlbstreams</strong> coverage can follow every inning, pitching duel, and ninth-inning rally seamlessly.',
      };
    }
    if (/ufc|mma|bellator|pfl|boxing/.test(l)) {
      return {
        sportLabel: 'combat sports',
        actionLabel: 'bell time',
        spotlightKw: 'mma streams',
        highlightLine:
          'Fight fans searching for <strong>mma streams</strong>, <strong>mmastreams</strong>, and <strong>methlabs boxing</strong> cards can catch prelims, co-main action, and main event rounds in crisp HD.',
      };
    }
    if (/nhl|hockey/.test(l)) {
      return {
        sportLabel: 'ice hockey',
        actionLabel: 'puck drop',
        spotlightKw: 'metastream',
        highlightLine:
          'Hockey fans enjoy smooth 60-minute rink coverage across all three periods and overtime shootouts with zero account gates.',
      };
    }
    return {
      sportLabel: 'football (soccer)',
      actionLabel: 'kickoff',
      spotlightKw: 'metastream',
      highlightLine:
        'Global soccer supporters watching <strong>' +
        escapeHtml(league || 'league football') +
        '</strong> get clean 90-minute pitch coverage, live local kickoff sync, and distraction-free light-mode navigation.',
    };
  }

  function renderMatchSeoArticle(match, clock, dateLabel) {
    const container = document.getElementById('watchMatchArticle');
    if (!container) return;

    const t1 = escapeHtml(match.teamOne);
    const t2 = escapeHtml(match.teamTwo);
    const lg = escapeHtml(match.league || 'Live Sports');
    const dt = escapeHtml(dateLabel || match.date || 'Today');
    const tm = escapeHtml(clock || match.time || 'Live');
    const ctx = getSportContext(match.league);

    container.innerHTML = `
      <section class="article-block accent-green">
        <h2>${t1} vs ${t2} Live Stream: ${lg} Preview &amp; Viewing Guide</h2>
        <p>
          Watch <strong>${t1} vs ${t2}</strong> live in the <strong>${lg}</strong> right here on <strong>Soccer100.site</strong>. Scheduled for <strong>${dt}</strong> at <strong>${tm}</strong> (converted automatically to your local timezone), this ${ctx.sportLabel} clash brings together two competitive sides in a high-stakes matchup. ${ctx.highlightLine}
        </p>
        <h3>Why Stream ${t1} vs ${t2} on Soccer100.site Instead of Mirror Clones?</h3>
        <p>
          Sports viewers looking for <strong>metastream</strong> or <strong>meth tv streaming</strong> schedules frequently run into unstable links across domains like <strong>methstreams cc</strong>, <strong>methstream li</strong>, <strong>methstream io</strong>, <strong>methstreams xyz</strong>, <strong>methstreams tv</strong>, and <strong>methstream.tv</strong>, or end up on risky misspellings such as <strong>m3th streams</strong> and <strong>meth.com streaming</strong>. On <strong>https://soccer100.site/</strong>, you get a clean light-mode player frame with one-click stream reload, zero mandatory sign-ups, and full schedule synchronization.
        </p>
      </section>

      <section class="article-block accent-blue">
        <h2>${lg} Coverage &amp; Multi-Sport Directory Highlights</h2>
        <p>
          While watching <strong>${t1}</strong> take on <strong>${t2}</strong>, you can also explore today's broader sports slate on our directory without losing your place. Our automated live feed covers domestic and international competitions throughout the week.
        </p>
        <div class="article-grid">
          <div class="article-mini-card">
            <h3>${t1} vs ${t2} Matchday Essentials</h3>
            <p>
              Keep the embedded 16:9 player sharp during ${ctx.actionLabel}. Alongside ${lg}, football and basketball followers can switch effortlessly to <strong>nfl streams methstreams</strong>, <strong>methstreams.com nfl</strong>, <strong>redzone methstreams</strong>, <strong>cfb methstreams</strong>, and <strong>nba streams methstreams</strong> schedules whenever games go live.
            </p>
          </div>
          <div class="article-mini-card">
            <h3>Baseball, Combat &amp; Major Tournaments</h3>
            <p>
              Beyond today's ${lg} fixture between ${t1} and ${t2}, our daily board dynamically lists <strong>mlbstreams</strong> baseball matchups, <strong>mma streams</strong> and <strong>mmastreams</strong> UFC fight nights, <strong>methlabs boxing</strong> title bouts, and championship golf coverage searched under <strong>methstreams masters</strong>.
            </p>
          </div>
        </div>
      </section>

      <section class="article-block accent-green">
        <h2>${t1} vs ${t2}: Match Quick Facts &amp; Playback FAQ</h2>
        <ul class="seo-checklist">
          <li><strong>Fixture:</strong> ${t1} vs ${t2} (${lg})</li>
          <li><strong>Scheduled ${ctx.actionLabel.charAt(0).toUpperCase() + ctx.actionLabel.slice(1)}:</strong> ${dt} at ${tm} (Local Time)</li>
          <li><strong>Directory Hub:</strong> <a href="https://soccer100.site/">https://soccer100.site/</a> (${ctx.spotlightKw} &amp; <strong>meth tv streaming</strong> guide)</li>
          <li><strong>Player Controls:</strong> Click <em>Reload Player</em> above if the feed freezes right before ${ctx.actionLabel}.</li>
        </ul>
        <h3>Frequently Asked Questions for ${t1} vs ${t2}</h3>
        <p>
          <strong>How do I watch ${t1} vs ${t2} without buffering?</strong> Use a modern browser, keep one stream tab active, and click the Reload Player button beneath the video box if the external embed server refreshes near ${ctx.actionLabel}. Our clean light-mode page keeps CPU usage low compared to heavy pop-up sites mimicking <strong>methstreams tv</strong> or <strong>metastream</strong>.
        </p>
        <p>
          <strong>Can I switch from ${t1} vs ${t2} to other live games?</strong> Yes! Scroll to the <em>More Live &amp; Upcoming Matches</em> section right below this guide, or return to the main <a href="index.html">Live Schedule</a> to switch across ${lg}, <strong>nba streams methstreams</strong>, <strong>mlbstreams</strong>, <strong>mma streams</strong>, <strong>cfb methstreams</strong>, and <strong>nfl streams methstreams</strong> feeds in one click.
        </p>
      </section>
    `;

    // Update meta title, description, OG tags, and SportsEvent JSON-LD for the active match
    const dynamicTitle = `${match.teamOne} vs ${match.teamTwo} (${match.league}) Live Stream | soccerstreams, buffstreams plus & buffstreams reddit | Soccer100.site`;
    document.title = dynamicTitle;

    const metaDesc = document.querySelector('meta[name="description"]');
    const dynamicDesc = `Watch ${match.teamOne} vs ${match.teamTwo} (${match.league}) live stream on Soccer100.site (${dateLabel} at ${clock}). Clean HD embed & sports directory for soccerstreams, buffstreams plus, buffstreams reddit, live soccer schedules, Premier League fixtures, La Liga, Serie A, and UEFA Champions League.`;
    if (metaDesc) {
      metaDesc.setAttribute('content', dynamicDesc);
    }
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', dynamicTitle);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', dynamicDesc);

    const oldLd = document.getElementById('dynamicMatchJsonLd');
    if (oldLd) oldLd.remove();
    const ld = document.createElement('script');
    ld.id = 'dynamicMatchJsonLd';
    ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SportsEvent',
      name: `${match.teamOne} vs ${match.teamTwo}`,
      sport: match.league || 'Sports',
      startDate: match.date ? `${match.date}T${match.time || '00:00'}:00Z` : undefined,
      url: `https://soccer100.site/watch.html?id=${encodeURIComponent(match.id)}`,
      competitor: [
        { '@type': 'SportsTeam', name: match.teamOne },
        { '@type': 'SportsTeam', name: match.teamTwo },
      ],
    });
    document.head.appendChild(ld);
  }

  /* ------------------------------------------------------------------------
     Watch Page: Embedded Player & Related Matches
     ------------------------------------------------------------------------ */
  async function initWatchPage() {
    const playerContainer = document.getElementById('watchPlayerContainer');
    if (!playerContainer) return;

    const params = new URLSearchParams(window.location.search);
    const matchId = params.get('id');

    const titleEl = document.getElementById('watchMatchTitle');
    const sbLeagueEl = document.getElementById('watchLeagueBadge');
    const sbTimeEl = document.getElementById('watchKickoffTime');
    const team1Logo = document.getElementById('watchTeamOneLogo');
    const team1Name = document.getElementById('watchTeamOneName');
    const team2Logo = document.getElementById('watchTeamTwoLogo');
    const team2Name = document.getElementById('watchTeamTwoName');
    const relatedEl = document.getElementById('relatedMatchesList');
    const reloadBtn = document.getElementById('reloadStreamBtn');
    const copyBtn = document.getElementById('copyLinkBtn');

    try {
      let matches = loadCache();
      if (!matches || !matches.length) {
        matches = await fetchMatches(false);
      } else {
        // Refresh silently to ensure latest iframeUrl
        fetchMatches(true)
          .then((fresh) => {
            if (fresh.length) saveCache(fresh);
          })
          .catch(() => {});
      }

      const match = matches.find((m) => String(m.id) === String(matchId)) || matches[0];
      if (!match) {
        playerContainer.innerHTML = `<div class="empty-state"><p>Match stream not found. <a href="index.html">Return to Live Schedule</a>.</p></div>`;
        return;
      }

      if (titleEl) titleEl.textContent = `${match.teamOne} vs ${match.teamTwo} Live Stream`;
      if (sbLeagueEl) sbLeagueEl.textContent = match.league || 'Live Sports';

      const { clock, dateLabel } = formatMatchDateTime(match.date, match.time);
      if (sbTimeEl) sbTimeEl.textContent = `${dateLabel} • ${clock}`;

      if (team1Logo) {
        team1Logo.src = match.teamOneLogo || FALLBACK_SVG;
        team1Logo.alt = match.teamOne;
      }
      if (team1Name) team1Name.textContent = match.teamOne;
      if (team2Logo) {
        team2Logo.src = match.teamTwoLogo || FALLBACK_SVG;
        team2Logo.alt = match.teamTwo;
      }
      if (team2Name) team2Name.textContent = match.teamTwo;

      renderMatchSeoArticle(match, clock, dateLabel);

      const renderIframe = () => {
        playerContainer.innerHTML = `
          <iframe
            id="streamIframe"
            src="${escapeHtml(match.iframeUrl)}"
            title="${escapeHtml(match.teamOne)} vs ${escapeHtml(match.teamTwo)} Stream"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowfullscreen
            referrerpolicy="no-referrer-when-downgrade"
          ></iframe>
        `;
      };
      renderIframe();

      if (reloadBtn) {
        reloadBtn.addEventListener('click', renderIframe);
      }

      initPlayerCenterAd();

      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(window.location.href);
            copyBtn.textContent = 'Link Copied!';
            setTimeout(() => {
              copyBtn.textContent = 'Share Match Link';
            }, 2000);
          } catch {
            copyBtn.textContent = 'Copy from Address Bar';
          }
        });
      }

      // Related matches
      if (relatedEl) {
        const others = matches
          .filter((m) => String(m.id) !== String(match.id))
          .sort((a, b) => (a.league === match.league ? -1 : b.league === match.league ? 1 : 0))
          .slice(0, 8);

        relatedEl.innerHTML = others
          .map((m) => {
            const t = formatMatchDateTime(m.date, m.time);
            return `
              <a class="match-row" href="watch.html?id=${encodeURIComponent(m.id)}">
                <div class="match-time-col">
                  <span class="match-clock">${escapeHtml(t.clock)}</span>
                  <span class="match-date-sub">${escapeHtml(m.league)}</span>
                </div>
                <div class="match-teams-col">
                  <div class="team-line">
                    <img class="team-logo" src="${escapeHtml(m.teamOneLogo || FALLBACK_SVG)}" alt="${escapeHtml(
              m.teamOne
            )}" loading="lazy" onerror="this.src='${FALLBACK_SVG}'" />
                    <span class="team-name">${escapeHtml(m.teamOne)}</span>
                  </div>
                  <div class="team-line">
                    <img class="team-logo" src="${escapeHtml(m.teamTwoLogo || FALLBACK_SVG)}" alt="${escapeHtml(
              m.teamTwo
            )}" loading="lazy" onerror="this.src='${FALLBACK_SVG}'" />
                    <span class="team-name">${escapeHtml(m.teamTwo)}</span>
                  </div>
                </div>
                <div class="match-cta-col">
                  <span class="btn-watch">Switch</span>
                </div>
              </a>
            `;
          })
          .join('');
      }
    } catch (err) {
      playerContainer.innerHTML = `<div class="empty-state"><p>Could not load match stream (${escapeHtml(
        err.message
      )}). <a href="index.html">Back to Schedule</a></p></div>`;
    }
  }

  /* ------------------------------------------------------------------------
     Contact Form Handler
     ------------------------------------------------------------------------ */
  function initContactForm() {
    const form = document.getElementById('contactForm');
    const feedback = document.getElementById('contactFormFeedback');
    if (!form || !feedback) return;

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      feedback.style.display = 'block';
      feedback.textContent =
        'Thank you for your message! Our editorial and support team at support@soccer100.site will review your inquiry shortly.';
      form.reset();
    });
  }

  /* ------------------------------------------------------------------------
     Watch Page: 300x250 Centered Player Ad + PopAd Click + 5-Min Reappear
     ------------------------------------------------------------------------ */
  let playerAdTimerId = null;

  function initPlayerCenterAd() {
    const adBox = document.getElementById('playerCenterAd');
    const adBody = document.getElementById('playerCenterAdBody');
    const closeBtn = document.getElementById('playerCenterAdClose');
    if (!adBox || !adBody || !closeBtn) return;

    if (!PLAYER_OVERLAY_AD_CONFIG.enabled) {
      adBox.classList.add('is-hidden');
      return;
    }

    // Visible automatically when player opens
    adBox.classList.remove('is-hidden');

    const getPopUrl = () =>
      (PLAYER_OVERLAY_AD_CONFIG.popUrl || POPADS_CONFIG.directUrl || '').trim();

    // Clicking the 300x250 ad activates the PopAd
    adBody.addEventListener('click', () => {
      const popUrl = getPopUrl();
      if (popUrl) {
        window.open(popUrl, '_blank', 'noopener,noreferrer');
      }
    });

    // 3-click close button cycle:
    // 1st click -> open PopAd (ad stays visible)
    // 2nd click -> reopen / reload 300x250 ad banner
    // 3rd click -> close overlay ad (reappears after 5 minutes)
    let closeStage = 0;

    function reload300x250Ad() {
      adBox.classList.remove('is-hidden');
      adBody.innerHTML = '';
      const cfg = document.createElement('script');
      cfg.type = 'text/javascript';
      cfg.text = "atOptions = { 'key': '34dd50dbe15d1bd04c7aa636745d8de7', 'format': 'iframe', 'height': 250, 'width': 300, 'params': {} };";
      const src = document.createElement('script');
      src.type = 'text/javascript';
      src.setAttribute('data-cfasync', 'false');
      src.src = 'https://czernik.org/22/34dd50dbe15d1bd04c7aa636745d8de7?r=' + Date.now();
      adBody.appendChild(cfg);
      adBody.appendChild(src);
    }

    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const popUrl = getPopUrl() || 'https://asiafilm.org/4/929d3dfd6016b1885fffcd2323125755';

      if (closeStage === 0) {
        // 1st click: open PopAd
        window.open(popUrl, '_blank', 'noopener,noreferrer');
        closeStage = 1;
      } else if (closeStage === 1) {
        // 2nd click: open / reload 300x250 ad
        reload300x250Ad();
        closeStage = 2;
      } else {
        // 3rd click: close overlay ad and reappear after 5 min
        adBox.classList.add('is-hidden');
        closeStage = 0;
        if (playerAdTimerId) {
          clearTimeout(playerAdTimerId);
        }
        const delayMs = Math.max(1, Number(PLAYER_OVERLAY_AD_CONFIG.reappearMinutes) || 5) * 60 * 1000;
        playerAdTimerId = setTimeout(() => {
          adBox.classList.remove('is-hidden');
          closeStage = 0;
        }, delayMs);
      }
    });
  }

  /* ------------------------------------------------------------------------
     PopAds / Direct-Link Click Handler (Main index.html Page Only)
     ------------------------------------------------------------------------ */
  function initPopAds() {
    if (!POPADS_CONFIG.enabled || !POPADS_CONFIG.directUrl) return;

    const isIndexPage = Boolean(document.getElementById('matchesBoard'));
    const isWatchPage = Boolean(document.getElementById('watchPlayerContainer'));

    // On watch.html: open PopAd in a new tab when clicking any link back to the main page (index.html)
    if (!isIndexPage && isWatchPage) {
      document.addEventListener('click', (e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
          return;
        }
        const link = e.target.closest('a[href]');
        if (!link || link.hasAttribute('data-no-pop')) return;

        const rawHref = (link.getAttribute('href') || '').trim().toLowerCase();
        const isMainPageLink =
          rawHref === 'index.html' ||
          rawHref === './' ||
          rawHref === '/' ||
          rawHref.startsWith('index.html#') ||
          rawHref.startsWith('index.html?');

        if (!isMainPageLink) return;

        try {
          window.open(POPADS_CONFIG.directUrl, '_blank', 'noopener,noreferrer');
        } catch {
          // Ignore popup blocker errors so index.html still opens immediately
        }
      }, true);
      return;
    }

    if (!isIndexPage) return;

    if (POPADS_CONFIG.scriptUrl) {
      const s = document.createElement('script');
      s.src = POPADS_CONFIG.scriptUrl;
      s.async = true;
      s.setAttribute('data-cfasync', 'false');
      document.body.appendChild(s);
    }

    // Simultaneous 1-click flow on main page links (including all "Watch Live" buttons):
    // Clicking opens the PopAd in a new tab AND lets watch.html open in the current tab immediately.
    document.addEventListener('click', (e) => {
      if (!POPADS_CONFIG.directUrl) return;
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
        return;
      }

      const link = e.target.closest('a[href]');
      if (!link || link.hasAttribute('data-no-pop')) return;

      const rawHref = (link.getAttribute('href') || '').trim();
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) {
        return;
      }

      if (POPADS_CONFIG.cooldownSeconds > 0) {
        try {
          const last = Number(sessionStorage.getItem(POPADS_LAST_TS_KEY) || 0);
          if (Date.now() - last < POPADS_CONFIG.cooldownSeconds * 1000) {
            return;
          }
        } catch {
          // Ignore storage errors
        }
      }

      try {
        sessionStorage.setItem(POPADS_LAST_TS_KEY, String(Date.now()));
      } catch {
        // Ignore storage errors
      }

      // Open PopAd in a new tab; do NOT call e.preventDefault() so watch.html opens immediately
      try {
        window.open(POPADS_CONFIG.directUrl, '_blank', 'noopener,noreferrer');
      } catch {
        // Ignore popup blocker errors so watch.html still opens
      }
    }, true);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initGlobalUI();
    initPopAds();
    initDirectoryPage();
    initWatchPage();
    initContactForm();
  });
})();
