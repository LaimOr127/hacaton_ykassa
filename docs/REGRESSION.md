# Регрессии интерфейса заказа

База редизайна — `2facf31`. Команды запускаются из корня слепка репозитория на симулированных базах pytest. Тесты провайдеров используют подмены. Сценарий браузера повторяется на отдельном экземпляре и отдельном хранилище.

| Модуль | Потребители и как проверить связи | Команда |
| --- | --- | --- |
| Старт, раскрытие cookie и офлайн | `rg -n 'public_routes\|site_header\|site_footer\|navigation-worker' app`. Страницы, сессии покупателя, закрытый профиль. | `python -m pytest tests/test_public_pages.py tests/test_private.py` |
| Витрина и состояние платежа | `rg -n 'order.js\|payment-motion\|render_storefront' app`. Покупательские маршруты, карточка оплаты, обновление между устройствами и касса продавца. | `node --test tests/test_order_ui.mjs tests/test_navigation_worker.mjs`, `python -m pytest tests/test_checkout.py tests/test_checkout_options.py tests/test_release_readiness.py` |
| Вход и кабинет | `rg -n 'cabinet.js\|merchant_routes\|account_routes' app`. Формы, история, каталог, отдельный доступ магазина. | `python -m pytest tests/test_merchants.py tests/test_account_sync.py tests/test_private.py` |

При изменении маршрута, общих CSS или шаблонов выполняется весь набор `python -m pytest` и проверки интерфейса. При изменении JavaScript повторяется `node --test tests/test_order_ui.mjs tests/test_navigation_worker.mjs`. Проверка в браузере включает переход «старт → витрина», редактирование заказа, подтверждение симуляции, раскрытие длинного прайса, кабинет, создание магазина, аккаунт на двух устройствах и отключённую сеть после явной установки офлайн-экрана.
