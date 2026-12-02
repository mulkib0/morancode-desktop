/**
 * `moran-model-picker` 이름공간 사전. 한국어·영어는 문구 정본(`copy.md` model-picker 절)에
 * 있으면 그대로, 없으면 Gemini Neon이 준 문구다(`work/p2-picker/copy-neon-1.md`). 모델 제공자 추가와
 * 검색어 지우기 세 키는 아홉 언어 모두 Neon Medium이 주었다(`work/p6-restore-picker/copy-neon-1.md`).
 */

/** English baseline; every other locale mirrors its keys. */
export const en = {
  'label': 'Model',
  'pill.aria': 'Current model: {model}, select model',
  'pill.fallback': 'Select model',
  'loading': 'Loading models…',
  'empty': 'No models available.',
  'retry': 'Try again',
  'error.load': 'Couldn\'t load models.',
  'error.select': 'Couldn\'t switch model: {message}',
  'error.sessionInUse': 'Can\'t switch models while this conversation is open in another window. Close the other window and try again.',
  'effort.label': 'Reasoning effort',
  'effort.default': 'Default',
  'command.description': 'Select the model for this conversation',
  'search.placeholder': 'Search models…',
  'search.empty': 'No matching models.',
  'option.loadError': 'Couldn\'t load: {message}',
  'provider.add': 'Add model provider',
  'provider.hint': 'Open Settings and go to Models to add a model provider.',
  'search.clear': 'Clear search',
  'locked': 'Set by your teacher',
}

/** Dictionary keys of the `moran-model-picker` namespace. */
export type ModelPickerKey = keyof typeof en

/** Simplified Chinese (required baseline locale). */
export const zh: Record<ModelPickerKey, string> = {
  'label': '模型',
  'pill.aria': '当前模型：{model}，选择模型',
  'pill.fallback': '请选择模型',
  'loading': '正在加载模型…',
  'empty': '暂无可用模型。',
  'retry': '重试',
  'error.load': '无法加载模型列表。',
  'error.select': '无法切换模型：{message}',
  'error.sessionInUse': '此会话正在另一个窗口中使用，无法切换模型。请关闭另一个窗口后重试。',
  'effort.label': '推理等级',
  'effort.default': '默认',
  'command.description': '选择本会话使用的模型',
  'search.placeholder': '搜索模型…',
  'search.empty': '没有匹配的模型。',
  'option.loadError': '加载失败：{message}',
  'provider.add': '添加模型提供商',
  'provider.hint': '请前往“设置”中的“模型”添加模型提供商。',
  'search.clear': '清除搜索',
  'locked': '老师已为你设好',
}

/** Korean. */
export const ko: Record<ModelPickerKey, string> = {
  'label': '모델',
  'pill.aria': '현재 모델: {model}, 모델 선택',
  'pill.fallback': '모델 선택',
  'loading': '모델 목록을 불러오는 중이에요…',
  'empty': '쓸 수 있는 모델이 없어요.',
  'retry': '다시 시도',
  'error.load': '모델 목록을 불러오지 못했어요.',
  'error.select': '모델을 바꾸지 못했어요: {message}',
  'error.sessionInUse': '다른 창에서 이 대화를 쓰고 있어 모델을 바꿀 수 없어요. 다른 창을 닫고 다시 시도해 주세요.',
  'effort.label': '추론 강도',
  'effort.default': '기본',
  'command.description': '이 대화에서 쓸 모델을 선택하세요',
  'search.placeholder': '모델 검색…',
  'search.empty': '일치하는 모델이 없어요.',
  'option.loadError': '불러오지 못했어요: {message}',
  'provider.add': '모델 제공자 추가',
  'provider.hint': '설정의 모델 탭에서 모델 제공자를 추가하세요.',
  'search.clear': '검색어 지우기',
  'locked': '선생님이 정했어요',
}

/** Japanese (Gemini 4 Neon Medium, .review/orchestration/desktop-app/work/p3-integrate-2/copy-neon-1.md). */
export const ja: Record<ModelPickerKey, string> = {
  'label': 'モデル',
  'pill.aria': '現在のモデル: {model}、モデルを選択',
  'pill.fallback': 'モデルを選択',
  'loading': 'モデルを読み込み中…',
  'empty': '利用できるモデルがありません。',
  'retry': '再試行',
  'error.load': 'モデルを読み込めませんでした。',
  'error.select': 'モデルを切り替えられませんでした: {message}',
  'error.sessionInUse': 'この会話が別のウィンドウで開いているため、モデルを切り替えられません。別のウィンドウを閉じてからもう一度お試しください。',
  'effort.label': '推論レベル',
  'effort.default': 'デフォルト',
  'command.description': 'この会話で使用するモデルを選択',
  'search.placeholder': 'モデルを検索…',
  'search.empty': '一致するモデルがありません。',
  'option.loadError': '読み込めませんでした: {message}',
  'provider.add': 'モデルプロバイダーを追加',
  'provider.hint': '設定の「モデル」タブからモデルプロバイダーを追加してください。',
  'search.clear': '検索をクリア',
  'locked': '先生が設定しました',
}

/** Spanish (Gemini 4 Neon Medium, .review/orchestration/desktop-app/work/p3-integrate-2/copy-neon-1.md). */
export const es: Record<ModelPickerKey, string> = {
  'label': 'Modelo',
  'pill.aria': 'Modelo actual: {model}, seleccionar modelo',
  'pill.fallback': 'Seleccionar modelo',
  'loading': 'Cargando modelos…',
  'empty': 'No hay modelos disponibles.',
  'retry': 'Intentar de nuevo',
  'error.load': 'No se pudieron cargar los modelos.',
  'error.select': 'No se pudo cambiar de modelo: {message}',
  'error.sessionInUse': 'No se puede cambiar de modelo mientras esta conversación está abierta en otra ventana. Cierra la otra ventana e inténtalo de nuevo.',
  'effort.label': 'Nivel de razonamiento',
  'effort.default': 'Predeterminado',
  'command.description': 'Seleccionar el modelo para esta conversación',
  'search.placeholder': 'Buscar modelos…',
  'search.empty': 'No hay modelos coincidentes.',
  'option.loadError': 'No se pudo cargar: {message}',
  'provider.add': 'Agregar proveedor de modelo',
  'provider.hint': 'Abre Configuración y ve a Modelos para agregar un proveedor de modelo.',
  'search.clear': 'Borrar búsqueda',
  'locked': 'Lo configuró tu profe',
}

/** French (Gemini 4 Neon Medium, .review/orchestration/desktop-app/work/p3-integrate-2/copy-neon-1.md). */
export const fr: Record<ModelPickerKey, string> = {
  'label': 'Modèle',
  'pill.aria': 'Modèle actuel : {model}, sélectionner un modèle',
  'pill.fallback': 'Sélectionner un modèle',
  'loading': 'Chargement des modèles…',
  'empty': 'Aucun modèle disponible.',
  'retry': 'Réessayer',
  'error.load': 'Impossible de charger les modèles.',
  'error.select': 'Impossible de changer de modèle : {message}',
  'error.sessionInUse': 'Impossible de changer de modèle tant que cette conversation est ouverte dans une autre fenêtre. Fermez l\'autre fenêtre et réessayez.',
  'effort.label': 'Niveau de raisonnement',
  'effort.default': 'Par défaut',
  'command.description': 'Sélectionner le modèle pour cette conversation',
  'search.placeholder': 'Rechercher des modèles…',
  'search.empty': 'Aucun modèle correspondant.',
  'option.loadError': 'Impossible de charger : {message}',
  'provider.add': 'Ajouter un fournisseur de modèles',
  'provider.hint': 'Ouvrez Paramètres, puis accédez à Modèles pour ajouter un fournisseur de modèles.',
  'search.clear': 'Effacer la recherche',
  'locked': 'Choisi par ton prof',
}

/** German (Gemini 4 Neon Medium, .review/orchestration/desktop-app/work/p3-integrate-2/copy-neon-1.md). */
export const de: Record<ModelPickerKey, string> = {
  'label': 'Modell',
  'pill.aria': 'Aktuelles Modell: {model}, Modell auswählen',
  'pill.fallback': 'Modell auswählen',
  'loading': 'Modelle werden geladen…',
  'empty': 'Keine Modelle verfügbar.',
  'retry': 'Erneut versuchen',
  'error.load': 'Modelle konnten nicht geladen werden.',
  'error.select': 'Modell konnte nicht gewechselt werden: {message}',
  'error.sessionInUse': 'Das Modell kann nicht gewechselt werden, solange diese Unterhaltung in einem anderen Fenster geöffnet ist. Schließen Sie das andere Fenster und versuchen Sie es erneut.',
  'effort.label': 'Denkaufwand',
  'effort.default': 'Standard',
  'command.description': 'Modell für diese Unterhaltung auswählen',
  'search.placeholder': 'Modelle suchen…',
  'search.empty': 'Keine passenden Modelle.',
  'option.loadError': 'Konnte nicht geladen werden: {message}',
  'provider.add': 'Modellanbieter hinzufügen',
  'provider.hint': 'Öffnen Sie die Einstellungen und wechseln Sie zu „Modelle“, um einen Modellanbieter hinzuzufügen.',
  'search.clear': 'Suche leeren',
  'locked': 'Von deiner Lehrkraft festgelegt',
}

/** Russian (Gemini 4 Neon Medium, .review/orchestration/desktop-app/work/p3-integrate-2/copy-neon-1.md). */
export const ru: Record<ModelPickerKey, string> = {
  'label': 'Модель',
  'pill.aria': 'Текущая модель: {model}, выбрать модель',
  'pill.fallback': 'Выбрать модель',
  'loading': 'Загрузка моделей…',
  'empty': 'Нет доступных моделей.',
  'retry': 'Повторить попытку',
  'error.load': 'Не удалось загрузить модели.',
  'error.select': 'Не удалось переключить модель: {message}',
  'error.sessionInUse': 'Невозможно переключить модель, пока этот диалог открыт в другом окне. Закройте другое окно и повторите попытку.',
  'effort.label': 'Уровень рассуждения',
  'effort.default': 'По умолчанию',
  'command.description': 'Выбрать модель для этого диалога',
  'search.placeholder': 'Поиск моделей…',
  'search.empty': 'Подходящих моделей не найдено.',
  'option.loadError': 'Не удалось загрузить: {message}',
  'provider.add': 'Добавить поставщика моделей',
  'provider.hint': 'Откройте «Настройки» и перейдите в раздел «Модели», чтобы добавить поставщика моделей.',
  'search.clear': 'Очистить поиск',
  'locked': 'Настроил учитель',
}

/** Portuguese (Brazil) (Gemini 4 Neon Medium, .review/orchestration/desktop-app/work/p3-integrate-2/copy-neon-1.md). */
export const pt: Record<ModelPickerKey, string> = {
  'label': 'Modelo',
  'pill.aria': 'Modelo atual: {model}, selecionar modelo',
  'pill.fallback': 'Selecionar modelo',
  'loading': 'Carregando modelos…',
  'empty': 'Nenhum modelo disponível.',
  'retry': 'Tentar novamente',
  'error.load': 'Não foi possível carregar os modelos.',
  'error.select': 'Não foi possível trocar de modelo: {message}',
  'error.sessionInUse': 'Não é possível trocar de modelo enquanto esta conversa estiver aberta em outra janela. Feche a outra janela e tente novamente.',
  'effort.label': 'Nível de raciocínio',
  'effort.default': 'Padrão',
  'command.description': 'Selecionar o modelo para esta conversa',
  'search.placeholder': 'Pesquisar modelos…',
  'search.empty': 'Nenhum modelo correspondente.',
  'option.loadError': 'Não foi possível carregar: {message}',
  'provider.add': 'Adicionar provedor de modelo',
  'provider.hint': 'Abra Configurações e acesse Modelos para adicionar um provedor de modelo.',
  'search.clear': 'Limpar pesquisa',
  'locked': 'Definido pelo seu professor',
}
