#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>

typedef void Any;

Any *g_application_get_default(void);
void g_action_map_add_action(Any *map, Any *action);
Any *g_simple_action_new_stateful(const char *name, const Any *parameter, Any *state);
Any *g_variant_new_boolean(int value);
unsigned long g_signal_connect_data(Any *object, const char *signal, void (*handler)(void), Any *data, Any *destroy, int flags);
unsigned g_signal_handlers_disconnect_matched(Any *object, int mask, unsigned id, unsigned detail, Any *closure, Any *handler, Any *data);
void g_object_unref(Any *object);
Any *g_menu_new(void);
void g_menu_append_section(Any *menu, const char *label, Any *section);
void g_menu_insert_item(Any *menu, int at, Any *item);
void g_menu_remove(Any *menu, int at);
Any *g_menu_item_new_from_model(Any *model, int at);
void g_menu_item_set_attribute(Any *item, const char *name, const char *format, ...);
void g_menu_item_set_submenu(Any *item, Any *submenu);
int g_menu_model_get_n_items(Any *model);
int g_menu_model_get_item_attribute(Any *model, int at, const char *name, const char *format, ...);
Any *g_menu_model_get_item_link(Any *model, int at, const char *link);

typedef struct { Any *shown, *kept; } Later;

static void postpone(Any *model);

static void fill(Any *action, Any *state, Later *later) {
  (void)state;
  g_signal_handlers_disconnect_matched(action, 16, 0, 0, NULL, NULL, later);
  postpone(later->kept);
  g_menu_append_section(later->shown, NULL, later->kept);
  free(later);
}

static void postpone(Any *model) {
  static int count;
  for (int at = 0; at < g_menu_model_get_n_items(model); at++) {
    Any *section = g_menu_model_get_item_link(model, at, "section");
    if (section) {
      postpone(section);
      g_object_unref(section);
      continue;
    }
    if (g_menu_model_get_item_attribute(model, at, "submenu-action", "s", NULL)) continue;
    Any *submenu = g_menu_model_get_item_link(model, at, "submenu");
    if (!submenu) continue;
    char name[32];
    snprintf(name, sizeof name, "app.submenu-%d", count++);
    Later *later = malloc(sizeof *later);
    *later = (Later){ g_menu_new(), submenu };
    Any *action = g_simple_action_new_stateful(name + 4, NULL, g_variant_new_boolean(0));
    g_signal_connect_data(action, "change-state", (void (*)(void))fill, later, NULL, 0);
    g_action_map_add_action(g_application_get_default(), action);
    Any *item = g_menu_item_new_from_model(model, at);
    g_menu_item_set_submenu(item, later->shown);
    g_menu_item_set_attribute(item, "submenu-action", "s", name);
    g_menu_remove(model, at);
    g_menu_insert_item(model, at, item);
    g_object_unref(item);
    g_object_unref(action);
  }
}

#define LATER(maker) \
  Any *maker(Any *model) { \
    postpone(model); \
    return ((Any * (*)(Any *)) dlsym(RTLD_NEXT, #maker))(model); \
  }

LATER(gtk_menu_new_from_model)
LATER(gtk_menu_bar_new_from_model)

__attribute__((constructor)) static void alone(void) { unsetenv("LD_PRELOAD"); }
