idf_component_register(SRCS "json_stream.c" "live_msg.c" "ws_client.c" "vad.c" "audio_util.c" "face.c" "font5x7.c" "form.c"
                       INCLUDE_DIRS "include")
target_compile_options(${COMPONENT_LIB} PRIVATE -O2 -Wall -Wextra)
