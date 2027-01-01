package com.arghadeep.autopalax.server;

import android.os.ParcelFileDescriptor;
import android.view.MotionEvent;
import android.view.Surface;

/** What the helper can do for the app. It runs with the rights of Android's "shell" user. */
interface IPalax {
    int version();
    /** Off: the hidden screen closes, and the helper does not bring the app back. */
    void on(boolean value);

    /** Makes the hidden screen and returns its number, or an old one. -1 when this phone cannot do it. */
    int openScreen(int width, int height, int dpi, in Surface surface);
    /** The number of the hidden screen, or -1 when there is none. */
    int screen();
    void setSurface(in Surface surface);
    void closeScreen();

    /** Starts an activity on a screen. The words are those of "am start". Returns what Android said. */
    String start(int display, in String[] words);
    void stopApp(String name);

    /** One or two fingers that move through points. points: x and y of finger 1, then of finger 2, for each time. */
    boolean gesture(int display, int fingers, in float[] points, in int[] times);
    oneway void touch(int display, in MotionEvent event);
    boolean key(int display, int code);
    /** "" when it worked, or what was wrong. */
    String type(int display, String text, boolean add);

    /** The apps on a screen, the one on top first. */
    String[] apps(int display);
    String read(int display, float scale);
    /** Waits until nothing has changed for a moment. */
    void settle(int quietMs, int maxMs);

    /** A PNG of the phone's own screen. */
    ParcelFileDescriptor shot();
    /** Switches the panel of the phone off or on, while everything goes on running. */
    boolean dark(boolean on);
    void wake();
    void keyboardOn(int display, boolean show);

    /** Starts the helper again from a newer version of the app. */
    void restart(String apk);
    void quit();
}
