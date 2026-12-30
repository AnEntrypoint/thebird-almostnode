#include <stdlib.h>

__attribute__((export_name("thebird_alloc"))) void *thebird_alloc(size_t size) {
    return malloc(size);
}

__attribute__((export_name("thebird_free"))) void thebird_free(void *pointer) {
    free(pointer);
}
