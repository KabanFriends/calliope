#ifndef CALLIOPE_MECARI_H_
#define CALLIOPE_MECARI_H_

#ifdef __cplusplus
extern "C" {
#endif

typedef struct CalliopeMecari CalliopeMecari;

// Memory-maps and verifies a Mecari pitch model (e.g. mecari_prons_pitch.bin,
// uncompressed). Returns NULL on failure and, if `error_out` is non-NULL, sets
// it to a message that must be released with calliope_mecari_free_string.
// The returned handle is safe to share between threads.
CalliopeMecari* calliope_mecari_open(const char* model_path, char** error_out);

void calliope_mecari_close(CalliopeMecari* mecari);

// Analyzes NUL-terminated UTF-8 `text`. Always returns a JSON string, to be
// released with calliope_mecari_free_string:
//   {"tokens":[{"surface":"東京","parts":[
//       {"pron":"とーきょー","accent":{"phraseStart":true,"downPitch":0}}]}]}
//   {"error":"..."}
// `accent` is null for parts without a predicted label. `downPitch` is the
// 1-based mora within this part after which pitch falls, 0 for none.
char* calliope_mecari_analyze(const CalliopeMecari* mecari, const char* text);

void calliope_mecari_free_string(char* str);

#ifdef __cplusplus
}
#endif

#endif  // CALLIOPE_MECARI_H_
