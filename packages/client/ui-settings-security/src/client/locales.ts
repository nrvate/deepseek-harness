/** Copy for the Security group of General settings. */
export const en = {
  'group': 'Security',
  'protectedPaths.title': 'Protect credential files',
  'protectedPaths.description': 'Keep sandboxed commands and file tools from reading SSH keys, cloud credentials, and saved logins. Turn this off if tools such as the GitHub CLI cannot sign in inside the sandbox.',
  'fetchApproval.title': 'Ask before fetching web pages',
  'fetchApproval.description': 'Show the address and ask before the web fetch tool opens a site. Sessions with full access never ask.',
  'secretRedaction.title': 'Hide secrets in tool results',
  'secretRedaction.description': 'Replace known credentials and common token formats before the model or the session log sees them.',
  'saved': 'Preference saved',
  'failed': 'Could not save preference',
}

/** Chinese dictionary, checked against the English keys. */
export const zh = {
  'group': '安全',
  'protectedPaths.title': '保护凭证文件',
  'protectedPaths.description': '阻止沙箱中的命令和文件工具读取 SSH 密钥、云凭证和已保存的登录信息。如果 GitHub CLI 等工具在沙箱中无法登录，可关闭此项。',
  'fetchApproval.title': '获取网页前先询问',
  'fetchApproval.description': '网页获取工具打开网站前显示地址并询问。拥有完全访问权限的会话不会询问。',
  'secretRedaction.title': '隐藏工具结果中的密钥',
  'secretRedaction.description': '在模型或会话日志看到之前，替换已知凭证和常见令牌格式。',
  'saved': '设置已保存',
  'failed': '无法保存设置',
} satisfies Record<keyof typeof en, string>

/** Japanese dictionary, checked against the English keys. */
export const ja = {
  'group': 'セキュリティ',
  'protectedPaths.title': '認証情報ファイルを保護',
  'protectedPaths.description': 'サンドボックス内のコマンドとファイルツールが SSH キー、クラウドの認証情報、保存済みのログイン情報を読み取れないようにします。GitHub CLI などがサンドボックス内でサインインできない場合はオフにしてください。',
  'fetchApproval.title': 'ウェブページの取得前に確認',
  'fetchApproval.description': 'ウェブ取得ツールがサイトを開く前にアドレスを表示して確認します。フルアクセスのセッションでは確認しません。',
  'secretRedaction.title': 'ツール結果のシークレットを隠す',
  'secretRedaction.description': 'モデルやセッションログに渡る前に、既知の認証情報と一般的なトークン形式を置き換えます。',
  'saved': '設定を保存しました',
  'failed': '設定を保存できませんでした',
} satisfies Record<keyof typeof en, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  'group': 'Seguridad',
  'protectedPaths.title': 'Proteger los archivos de credenciales',
  'protectedPaths.description': 'Impide que los comandos en el entorno aislado y las herramientas de archivos lean claves SSH, credenciales de la nube e inicios de sesión guardados. Desactívalo si herramientas como la CLI de GitHub no pueden iniciar sesión en el entorno aislado.',
  'fetchApproval.title': 'Preguntar antes de obtener páginas web',
  'fetchApproval.description': 'Muestra la dirección y pregunta antes de que la herramienta de obtención web abra un sitio. Las sesiones con acceso completo nunca preguntan.',
  'secretRedaction.title': 'Ocultar secretos en los resultados de herramientas',
  'secretRedaction.description': 'Reemplaza las credenciales conocidas y los formatos de token habituales antes de que los vean el modelo o el registro de la sesión.',
  'saved': 'Preferencia guardada',
  'failed': 'No se pudo guardar la preferencia',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  'group': 'Sécurité',
  'protectedPaths.title': "Protéger les fichiers d'identifiants",
  'protectedPaths.description': 'Empêche les commandes en bac à sable et les outils de fichiers de lire les clés SSH, les identifiants cloud et les connexions enregistrées. Désactivez cette option si des outils comme la CLI GitHub ne peuvent pas se connecter dans le bac à sable.',
  'fetchApproval.title': 'Demander avant de récupérer des pages web',
  'fetchApproval.description': "Affiche l'adresse et demande confirmation avant que l'outil de récupération web n'ouvre un site. Les sessions avec accès complet ne demandent jamais.",
  'secretRedaction.title': 'Masquer les secrets dans les résultats des outils',
  'secretRedaction.description': 'Remplace les identifiants connus et les formats de jetons courants avant que le modèle ou le journal de session ne les voie.',
  'saved': 'Préférence enregistrée',
  'failed': "Impossible d'enregistrer la préférence",
} satisfies Record<keyof typeof en, string>

/** German dictionary, checked against the English keys. */
export const de = {
  'group': 'Sicherheit',
  'protectedPaths.title': 'Dateien mit Anmeldedaten schützen',
  'protectedPaths.description': 'Verhindert, dass Befehle in der Sandbox und Dateitools SSH-Schlüssel, Cloud-Anmeldedaten und gespeicherte Logins lesen. Deaktivieren Sie dies, wenn sich Tools wie die GitHub CLI in der Sandbox nicht anmelden können.',
  'fetchApproval.title': 'Vor dem Abrufen von Webseiten fragen',
  'fetchApproval.description': 'Zeigt die Adresse an und fragt, bevor das Webabruf-Tool eine Website öffnet. Sitzungen mit Vollzugriff fragen nie.',
  'secretRedaction.title': 'Geheimnisse in Tool-Ergebnissen verbergen',
  'secretRedaction.description': 'Ersetzt bekannte Anmeldedaten und gängige Token-Formate, bevor das Modell oder das Sitzungsprotokoll sie sieht.',
  'saved': 'Einstellung gespeichert',
  'failed': 'Einstellung konnte nicht gespeichert werden',
} satisfies Record<keyof typeof en, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  'group': 'Безопасность',
  'protectedPaths.title': 'Защищать файлы с учётными данными',
  'protectedPaths.description': 'Не позволяет командам в песочнице и файловым инструментам читать ключи SSH, облачные учётные данные и сохранённые входы. Отключите, если такие инструменты, как GitHub CLI, не могут войти в систему из песочницы.',
  'fetchApproval.title': 'Спрашивать перед загрузкой веб-страниц',
  'fetchApproval.description': 'Показывает адрес и спрашивает, прежде чем инструмент загрузки откроет сайт. Сессии с полным доступом никогда не спрашивают.',
  'secretRedaction.title': 'Скрывать секреты в результатах инструментов',
  'secretRedaction.description': 'Заменяет известные учётные данные и распространённые форматы токенов до того, как их увидят модель или журнал сессии.',
  'saved': 'Настройка сохранена',
  'failed': 'Не удалось сохранить настройку',
} satisfies Record<keyof typeof en, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  'group': 'Segurança',
  'protectedPaths.title': 'Proteger arquivos de credenciais',
  'protectedPaths.description': 'Impede que comandos no sandbox e ferramentas de arquivo leiam chaves SSH, credenciais de nuvem e logins salvos. Desative se ferramentas como a CLI do GitHub não conseguirem entrar no sandbox.',
  'fetchApproval.title': 'Perguntar antes de buscar páginas da web',
  'fetchApproval.description': 'Mostra o endereço e pergunta antes que a ferramenta de busca na web abra um site. Sessões com acesso total nunca perguntam.',
  'secretRedaction.title': 'Ocultar segredos nos resultados das ferramentas',
  'secretRedaction.description': 'Substitui credenciais conhecidas e formatos comuns de token antes que o modelo ou o log da sessão os vejam.',
  'saved': 'Preferência salva',
  'failed': 'Não foi possível salvar a preferência',
} satisfies Record<keyof typeof en, string>
