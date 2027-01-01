import { showInstall } from '../pwa.ts'
import type { SupabaseStorageProvider } from '../backend/storage.ts'
import { roles, validName, type Role } from '../classes.ts'
import { roster as mounts } from '../mounts.ts'
import { chooseCharacter } from './creation.ts'
import { mountTurnstile } from './turnstile.ts'

const fields = `<label>Email<input name="email" type="email" autocomplete="email" placeholder="rider@example.com" required></label>
<label>Password<span><input name="password" type="password" autocomplete="current-password" minlength="8" required placeholder="8+ characters"><button type="button" data-eye>Show</button></span></label>`
const reason = (e: unknown) => (e instanceof Error ? e.message : 'Connection failed. Please retry.')
function wire(form: HTMLFormElement) {
  const pass = form.querySelector<HTMLInputElement>('[name=password]')!,
    email = form.querySelector<HTMLInputElement>('[name=email]')!,
    eye = form.querySelector<HTMLButtonElement>('[data-eye]')!
  eye.onclick = () => {
    const hidden = pass.type === 'password'
    pass.type = hidden ? 'text' : 'password'
    eye.textContent = hidden ? 'Hide' : 'Show'
  }
  return { pass, email }
}
function localHero() {
  try {
    const local =
      JSON.parse(localStorage.windreachSolo || 'null') ?? JSON.parse(localStorage.heroes || '[]')[0]
    if (local && validName(local.name) && roles.includes(local.role))
      return { name: String(local.name), role: local.role as Role }
  } catch {
    /* A corrupt offline save must not prevent login. */
  }
}
export async function accountGate(store: SupabaseStorageProvider): Promise<Role> {
  const gate = document.createElement('section')
  gate.id = 'accountGate'
  gate.innerHTML = `<div class="havenBrand"><img src="/crest-online.svg" alt=""><h1>Windreach</h1><b>DRAGON REALMS</b><small></small></div><article aria-label="Account and realm"><p>Connecting to the realm…</p></article>`
  document.body.append(gate)
  gate.querySelector('small')!.textContent = store.name
  const box = gate.querySelector('article')!
  await window.windreachBoot.ready()
  return new Promise<Role>((resolve) => {
    const enter = (role: Role) => {
      gate.hidden = false
      box.innerHTML = '<p role="status">Restoring your character…</p>'
      history.replaceState(null, '', location.pathname)
      resolve(role)
    }
    const create = (hero?: ReturnType<typeof localHero>) => {
      gate.hidden = true
      void chooseCharacter(store, hero).then(enter)
    }
    async function roster(instant = false) {
      const entries = await store.roster()
      const current = entries.find((e) => e.token === sessionStorage.onlineHero)
      if (current && location.hash !== '#characters') {
        store.select(current)
        return enter(current.role)
      }
      const local = localHero()
      if (instant && !entries.length && !local) return create()
      box.innerHTML = `<header>YOUR HEROES　·　${entries.length} / 4</header><h2>Choose a character</h2><div class="heroList"></div>
 ${entries.length < 4 ? '<button class="primary" id="newOnline">Create New Character</button>' : ''}
 ${entries.length < 4 ? '<button id="importLocal">Import Local Character</button>' : ''}
  <button id="leaveAccount">${store.guest ? 'Leave guest account' : 'Sign out'}</button><output></output>`
      const list = box.querySelector('.heroList')!
      for (const e of entries) {
        const b = document.createElement('button')
        b.innerHTML = '<span><strong></strong><small></small></span>Enter Realm →'
        b.querySelector('strong')!.textContent = e.name + ' · ' + e.role
        b.querySelector('small')!.textContent =
          'Lv ' + e.level + ' · ' + e.cp + ' CP' + (e.mount >= 0 ? ' · ' + mounts[e.mount]?.name : '')
        b.onclick = () => {
          store.select(e)
          enter(e.role)
        }
        list.append(b)
      }
      const add = box.querySelector<HTMLButtonElement>('#newOnline'),
        copy = box.querySelector<HTMLButtonElement>('#importLocal')
      if (add) add.onclick = () => create()
      if (copy)
        copy.onclick = () => {
          copy.hidden = true
          const form = document.createElement('form')
          form.innerHTML =
            '<p>Use a one-time code from the original LAN realm to transfer progress. Without a code you can copy a local name and class at level 1.</p><label>Online nickname<input name="hero" required pattern="[A-Za-z0-9]{3,16}" maxlength="16"></label><label>Transfer code<input name="code" autocomplete="off" required placeholder="From your realm operator"></label><button>Import character</button>'
          const field = form.querySelector<HTMLInputElement>('[name=hero]')!
          if (local) {
            field.value = local.name
            const clone = document.createElement('button')
            clone.type = 'button'
            clone.textContent = 'Copy ' + local.name + ' · ' + local.role + ' at level 1'
            clone.onclick = () => create(local)
            form.append(clone)
          }
          copy.after(form)
          form.onsubmit = async (e) => {
            e.preventDefault()
            const out = box.querySelector('output')!
            try {
              const check = await store.check(field.value)
              if (!check.available) throw Error(check.reason)
              await store.rpc('rpc_import_character', {
                p_code: new FormData(form).get('code'),
                p_nickname: field.value,
              })
              await roster()
            } catch (error) {
              out.textContent = reason(error)
            }
          }
        }
      box.querySelector<HTMLButtonElement>('#leaveAccount')!.onclick = async () => {
        if (store.guest && !confirm('An unbound guest cannot sign back in. Leave this account?')) return
        const { error } = await store.sdk.auth.signOut({ scope: 'local' })
        if (error) {
          box.querySelector('output')!.textContent = error.message
          return
        }
        sessionStorage.removeItem('onlineHero')
        location.reload()
      }
    }
    function login() {
      box.innerHTML = `<header>REALM GATE</header><h2>Begin your journey</h2>
 <form class="realmLogin" novalidate>
   <div class="credentials">
     <div class="authTabs"><button type="button" aria-pressed="true">Sign In</button><button type="button" aria-pressed="false">Create Account</button></div>
     ${fields}
   </div>
   <div class="access">
     <div class="challenge"></div>
     <div class="checkStatus" role="status"></div>
     <button type="button" class="retryCheck" hidden>Try again</button>
     <output role="status"></output>
     <button id="signIn" type="submit" disabled>Sign In　→</button>
     <button class="primary" id="guestPlay" type="button" disabled>✦　Play Instantly (Guest)</button>
   </div>
   <p>Bind an email later in Settings to play across devices.</p>
 </form><button type="button" id="gateInstall" hidden></button>`
      showInstall()
      const form = box.querySelector('form')!,
        { pass, email } = wire(form),
        out = form.querySelector('output')!,
        tabs = form.querySelectorAll<HTMLButtonElement>('.authTabs button'),
        submit = form.querySelector<HTMLButtonElement>('#signIn')!,
        guest = form.querySelector<HTMLButtonElement>('#guestPlay')!,
        status = form.querySelector<HTMLElement>('.checkStatus')!,
        retry = form.querySelector<HTMLButtonElement>('.retryCheck')!
      let register = false,
        busy = false
      const check = mountTurnstile(
        form.querySelector<HTMLElement>('.challenge')!,
        (ready, message, action) => {
          submit.disabled = guest.disabled = busy || !ready
          status.textContent = message
          retry.hidden = !action
          retry.textContent = action === 'reload' ? 'Reload page' : 'Verify again'
          retry.onclick = () => (action === 'reload' ? location.reload() : check.reset())
        },
      )
      tabs.forEach((b, i) =>
        b.addEventListener('click', () => {
          register = !!i
          out.textContent = ''
          pass.autocomplete = register ? 'new-password' : 'current-password'
          tabs.forEach((t) => t.setAttribute('aria-pressed', String(b === t)))
          submit.textContent = b.textContent + '　→'
        }),
      )
      async function run(mode: 'guest' | 'login' | 'register') {
        const captchaToken = check.getToken()
        if (busy || !captchaToken) return
        busy = true
        let signedIn = false
        submit.disabled = guest.disabled = retry.disabled = true
        tabs.forEach((tab) => (tab.disabled = true))
        try {
          if (mode !== 'guest' && !email.validity.valid) {
            out.textContent = 'Enter a valid email address.'
            email.focus()
            return
          }
          if (mode !== 'guest' && pass.value.length < 8) {
            out.textContent = 'Use at least 8 characters.'
            pass.focus()
            return
          }
          out.textContent = 'Connecting…'
          signedIn = await store.login(mode, email.value.trim(), pass.value, captchaToken)
          if (!signedIn) out.textContent = 'Check your email to confirm your account, then sign in.'
        } catch (e) {
          out.textContent = reason(e)
        } finally {
          busy = signedIn
          check.reset()
          if (signedIn) check.destroy()
          else {
            retry.disabled = false
            tabs.forEach((tab) => (tab.disabled = false))
          }
        }
        if (signedIn) {
          box.innerHTML = '<p role="status">Loading your heroes…</p>'
          try {
            await roster(mode === 'guest')
          } catch (e) {
            unavailable(e)
          }
        }
      }
      guest.onclick = () => void run('guest')
      form.onsubmit = (e) => {
        e.preventDefault()
        void run(register ? 'register' : 'login')
      }
    }
    function unavailable(e: unknown) {
      box.innerHTML = '<h2>Realm unavailable</h2><output></output><button>Reconnect</button>'
      box.querySelector('output')!.textContent = reason(e)
      box.querySelector('button')!.onclick = () => void start()
    }
    async function start() {
      try {
        if (await store.resume()) await roster()
        else login()
      } catch (e) {
        unavailable(e)
      }
    }
    void start()
  })
}
export function accountSettings(parent: HTMLElement, store: SupabaseStorageProvider) {
  const card = document.createElement('section')
  card.className = 'bindCard'
  card.innerHTML = `<details ${store.guest ? 'open' : ''}><summary>${store.guest ? 'Guest Account · Bind Email & Password' : 'Account · Set password'}</summary>
 <p>${store.guest ? 'Protect your heroes and play on both PC and phone. Confirm your email first, then return to Settings to set a password.' : 'Finish linking or update your password.'}</p>
 <form>${fields}<button>Save account</button><output role="status"></output></form></details>`
  parent.querySelector('#networkPill')!.after(card)
  const form = card.querySelector('form')!,
    out = form.querySelector('output')!,
    { pass, email } = wire(form)
  pass.autocomplete = 'new-password'
  if (!store.guest) {
    email.disabled = true
    email.closest('label')!.hidden = true
  } else {
    pass.disabled = true
    pass.closest('label')!.hidden = true
    form.querySelector('button:not([type])')!.textContent = 'Send confirmation email'
  }
  form.onkeydown = (e) => e.stopPropagation()
  const showPassword = () => {
    card.remove()
    accountSettings(parent, store)
    parent.querySelector<HTMLDetailsElement>('.bindCard details')!.open = true
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const btn = form.querySelector<HTMLButtonElement>('button:not([type])')!
    btn.disabled = true
    try {
      const done = await store.bind(email.value.trim(), pass.value)
      if (done) {
        card.textContent = 'Email account protected. Your heroes are saved.'
        return
      }
      if (!store.guest) {
        showPassword()
        return
      }
      out.textContent = 'Confirm your email, then check here to set a password.'
      btn.textContent = 'Resend confirmation'
      if (!form.querySelector('[data-confirmed]')) {
        const check = document.createElement('button')
        check.type = 'button'
        check.dataset.confirmed = ''
        check.textContent = 'I’ve confirmed my email'
        check.onclick = async () => {
          check.disabled = true
          try {
            if (await store.checkBinding()) showPassword()
            else out.textContent = 'Email still pending. Open the confirmation link and try again.'
          } catch (e) {
            out.textContent = reason(e)
          } finally {
            check.disabled = false
          }
        }
        form.append(check)
      }
    } catch (error) {
      out.textContent = reason(error)
    } finally {
      btn.disabled = false
    }
  }
}
