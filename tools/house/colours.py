"""Paint colours (linear reflectance) used by previews and the bake; photo textures add the surface detail."""
COL = {
    "red_oxide": (.30, .060, .035), "terrazzo": (.42, .39, .34), "cement": (.24, .23, .21), "tile_floor": (.30, .33, .33),
    "oil_green": (.10, .23, .17), "oil_brown": (.23, .12, .07), "oil_blue": (.09, .19, .27), "tile_white": (.62, .62, .58),
    "bare_plaster": (.36, .33, .28), "distemper_cream": (.62, .53, .36), "distemper_yellow": (.66, .50, .22), "distemper_blue": (.34, .48, .53),
    "border_line": (.09, .03, .02), "skirting": (.13, .035, .025), "ceiling_white": (.64, .62, .57), "reveal": (.58, .54, .45),
    "threshold": (.20, .19, .18), "sill": (.35, .33, .30), "window_wood": (.08, .17, .14), "grille_iron": (.05, .05, .052),
    "door_paint": (.12, .25, .22), "door_varnish": (.17, .07, .03), "door_frame": (.07, .15, .13), "steel_worn": (.38, .37, .35),
    "rail_wood": (.16, .07, .03), "fan_brown": (.13, .08, .05), "bakelite_brown": (.10, .04, .02), "bakelite_black": (.02, .02, .02),
    "conduit": (.55, .52, .44), "paint_patch": (.74, .66, .49), "plastic_black": (.02, .02, .022), "led_red": (.9, .05, .03),
    "ext_paint": (.50, .40, .26), "ground": (.10, .09, .06), "roof": (.25, .24, .22), "glass": (.03, .04, .05),
    "set_piece": (.55, .42, .20), "plain_piece": (.30, .28, .25),
}
COL.update({
    "plastic_white": (.60, .59, .55), "cane": (.40, .23, .10), "cushion_mustard": (.52, .29, .04), "mic_mesh": (.18, .18, .18), "enamel_white": (.68, .68, .64),
    "brass_dull": (.36, .24, .09), "lampshade": (.66, .52, .32), "rubber": (.025, .025, .025), "camera_body": (.03, .03, .033), "lens_glass": (.02, .02, .05),
    "mic_foam": (.03, .03, .03), "cardboard": (.34, .22, .12), "packing_tape": (.42, .28, .13), "sunmica_wood": (.27, .14, .06), "tv_shell": (.09, .075, .06),
    "crt_glass": (.05, .06, .055), "granite_black": (.05, .05, .05), "aluminium_old": (.42, .41, .39), "sink_dark": (.12, .12, .12), "enamel_cream": (.60, .52, .34),
    "paper_white": (.70, .67, .58), "tally_red": (.48, .035, .025), "cloth_check": (.50, .13, .10), "food_rice": (.68, .62, .46), "food_curry": (.42, .14, .03),
    "food_fried": (.44, .22, .05), "bottle_dark": (.07, .025, .01), "plastic_red": (.45, .04, .03), "gas_red": (.42, .04, .03), "leather_brown": (.16, .07, .03),
    "plastic_blue": (.05, .15, .38), "almirah_steel": (.22, .28, .25), "mirror_old": (.34, .37, .36), "wire_red": (.35, .03, .02), "case_black": (.035, .035, .035),
    "cloth_black": (.03, .03, .032), "cloth_teal": (.03, .22, .22), "cloth_white": (.62, .60, .55), "mannequin_skin": (.58, .45, .33), "plywood": (.42, .28, .15),
    "foam_grey": (.20, .20, .20), "jute": (.36, .25, .13), "sheet_white": (.66, .63, .57), "quilt_teal": (.05, .20, .21), "plastic_wrap": (.50, .54, .55),
    "rexine_brown": (.15, .065, .035), "foam_yellow": (.60, .42, .12), "chroma_green": (.03, .42, .07), "key_grey": (.16, .16, .16), "cork": (.36, .22, .11),
    "photo_a": (.22, .16, .12), "photo_b": (.12, .20, .24), "photo_c": (.30, .22, .10), "ticking_stripe": (.48, .44, .38), "sheet_grey": (.40, .40, .38),
})
EMIT = {"glow_warm": (9, 5.2, 2.2), "glow_ring": (9, 8.2, 7.2), "glow_soft": (5, 4.7, 4.3), "led_red": (4, .15, .08), "screen_blue": (.25, .5, .9),
        "screen_edit": (.5, .75, 1.2), "screen_chat": (.8, .8, .9)}
COL.update({  # Vikku
    "tracksuit_teal": (.025, .20, .19), "tracksuit_dark": (.012, .07, .07), "stripe_cream": (.62, .55, .40), "skin": (.27, .14, .08), "hair_black": (.015, .012, .012),
    "print_white": (.72, .70, .64), "print_skin": (.56, .30, .16), "print_hair": (.03, .02, .02), "print_eye": (.78, .77, .72), "print_iris": (.16, .07, .03),
    "print_shade": (.36, .17, .09), "print_lip": (.42, .10, .07), "print_tongue": (.50, .13, .11), "print_blush": (.60, .24, .14), "hole_black": (.006, .005, .005),
    "eye_wet": (.55, .50, .44), "lungi_grey": (.22, .22, .23), "lungi_check": (.13, .13, .15), "lungi_border": (.05, .05, .07),
})
EMIT["glow_phone"] = (14, 16, 18)
EMIT.update({"far_window": (.55, .33, .12), "sky_low": (.020, .017, .022), "sky_high": (.006, .008, .016)})
