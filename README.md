# Claude Chats

Chat pro Marca a Pavla v panelu vedle konverzace v Claude Code. Umí zprávy a prompty. Prompt jde jedním klikem vložit do Claude nebo zkopírovat.

**Přijatý prompt se nikdy nespustí sám.** Tlačítko „Vložit do Claude“ ho jen napíše do pole. Přečti si ho a odešli ho sám.

## Instalace

1. **Přijmi pozvánku** do soukromého repa se zprávami (Pavel): https://github.com/marcokrystyn/claude-chats-zpravy/invitations
2. **Nainstaluj GitHub CLI.** Na Windows v PowerShellu:

   ```powershell
   winget install --id GitHub.cli
   ```

   Na Macu: `brew install gh`
3. **Přihlas se** svým účtem v novém okně terminálu:

   ```powershell
   gh auth login
   ```

   Vyber GitHub.com, HTTPS a přihlášení přes prohlížeč.
4. **Aktualizuj aplikaci Claude**, úplně ji ukonči (i z lišty u hodin) a znovu spusť.
5. **Přidej chat.** V záložce Code klikni na **+** vedle pole pro zprávu → **Plugins** → **Add marketplace**, zadej `marcokrystyn/Claude-chats` a pak u `team-chats` klikni na **Add plugin**.
6. **Otevři nové sezení** v záložce Code. Panel se otevře vedle konverzace. Když ho zavřeš, vrátíš ho příkazem `/chats`.

Kdo má v terminálu příkaz `claude`, může místo kroku 5 spustit:

```powershell
claude plugin marketplace add marcokrystyn/Claude-chats
```

```powershell
claude plugin install team-chats@team-chats
```

## Používání

- **Poslat zprávu** (nebo Enter) pošle běžnou zprávu, **Poslat jako prompt** pošle text jako prompt.
- Nejnovější zprávy jsou nahoře, hned pod psacím polem.
- Nové zprávy se načítají samy každé 3 sekundy, dokud je panel otevřený.

## Kde jsou zprávy a kdo je vidí

Zprávy jsou komentáře v soukromém repu `marcokrystyn/claude-chats-zpravy`. Číst a psát může jen ten, kdo do něj má přístup. Toto repo s kódem je veřejné, proto sem zprávy ani hesla nepatří.

- Zprávy nejsou šifrované mezi vámi: chrání je přístup k repu na GitHubu. Neposílejte si v nich hesla a klíče.
- Chat používá přihlášení z GitHub CLI. Přihlašovací klíč nikam neukládá a posílá ho jen na `api.github.com`.
- Při prvním spuštění vypne e-maily z repa se zprávami, jinak by GitHub posílal e-mail ke každé zprávě.

## Co první verze neumí

- Načítá posledních 100 zpráv.
- Zprávu nejde v panelu upravit ani smazat. Jde to na GitHubu.
- Se zavřenou aplikací Claude nebo zavřeným panelem upozornění nechodí.
- Obrázky, profily a feed zatím nejsou.

## Vývoj

Kdo je v chatu a kde jsou zprávy, určuje `mods/team-chats/hooks/config.ts`.

```powershell
claude plugin validate mods/team-chats
```

```powershell
claude plugin test mods/team-chats
```
