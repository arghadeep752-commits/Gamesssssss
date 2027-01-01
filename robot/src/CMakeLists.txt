idf_component_register(SRCS "main.c" "brain.c" "portal.c" "settings.c" "hal_esp32.c" "hal_sim.c"
                       EMBED_TXTFILES "page.html"
                       PRIV_REQUIRES core app_update esp_app_format esp_driver_gpio esp_driver_i2c esp_driver_i2s esp_eth esp_http_server
                                     esp_netif esp_timer esp_wifi esp-tls lwip mbedtls nvs_flash)
target_compile_options(${COMPONENT_LIB} PRIVATE -O2)
